'use client';

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Drawer, Dropdown, Input, InputNumber, Modal, Segmented, Select } from 'antd';
import {
  ArrowRight,
  CircleCheck,
  CircleDashed,
  Ellipsis,
  Gauge,
  Info,
  ScrollText,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { Banner, Button, StatusChip, type StatusTone } from '@/components/ui';
import { focusRing } from '@/components/ui/focus';
import { BarChart } from '@/components/overview/BarChart';
import { PanelError, PanelSkeleton, clock, num, rwf } from '@/components/overview/panels';
import { kigaliWindow } from '@/lib/kigali';
import { cx } from '@/lib/cx';
import {
  PUMP_PRODUCT_SETS,
  connectorShort,
  formatIndex,
  formatMeter,
  normalizeProductType,
  pointLabel,
  productName,
  productSetFromKey,
  productSetKey,
  productSetName,
  pumpProductSetChoices,
  pumpProducts,
  type PumpProductFields,
} from '@/lib/product-types';
import type { ProductType } from '@/types';
import { ProductTags } from './ProductTags';
import { ProductDot } from '@/components/stock/views';
import { stockName, type TankLevel } from '@/components/stock/data';
import {
  addPoint,
  endMaintenance,
  getLog,
  getSeries,
  nextNumber,
  setMeters,
  startMaintenance,
  type Maintenance,
  type MeterProduct,
  type Point,
  type PumpMeter,
  type PumpSeries,
} from './data';

const LIVE: Record<Point['status'], { label: string; tone: StatusTone; icon: LucideIcon }> = {
  in_use: { label: 'In use', tone: 'success', icon: CircleCheck },
  idle: { label: 'Idle', tone: 'success', icon: CircleCheck },
  charging: { label: 'Charging', tone: 'info', icon: Info },
  available: { label: 'Available', tone: 'success', icon: CircleCheck },
  offline: { label: 'Offline', tone: 'neutral', icon: CircleDashed },
};

const one = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const kigaliDay = (iso: string) => new Date(Date.parse(iso) + 2 * 3600_000).toISOString().slice(0, 10);
export const sinceLabel = (iso: string, now = Date.now()) => {
  const today = kigaliDay(new Date(now).toISOString());
  if (kigaliDay(iso) === today) return clock(iso);
  if (kigaliDay(iso) === kigaliDay(new Date(now - 86_400_000).toISOString())) return `yesterday at ${clock(iso)}`;
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kigali',
  }).format(new Date(iso));
};
/** The card's "Last sale": a time today, "Yesterday", or the day alone, so it fits its column. */
export const lastSale = (iso: string | null, now: number) => {
  if (!iso) return 'Never';
  const d = sinceLabel(iso, now);
  if (d.startsWith('yesterday')) return 'Yesterday';
  if (/^\d{2}:\d{2}$/.test(d)) return d;
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Kigali' }).format(
    new Date(iso),
  );
};

/**
 * The card's line under the name: product and price, plus connector and power for a
 * charger. The live row prices only its first product, so a dual pump's other price
 * comes from `prices` (the station's prices in force); until they load it is named only.
 */
export function pointMeta(p: Point, prices?: Partial<Record<string, number | null>>): string {
  const types = pumpProducts(p);
  if (types.length > 1) {
    if (!prices) return productSetName(types);
    const first = normalizeProductType(p.product_type);
    return types
      .map((t, i) => {
        const v = t === first && p.price_per_unit !== null ? p.price_per_unit : (prices[t] ?? null);
        return `${i ? productName(t).toLowerCase() : productName(t)} ${v === null ? 'no price set' : rwf(v)}`;
      })
      .join(' · ');
  }
  const name = productName(p.product_type).replace(/^EV · /, '');
  const price =
    p.price_per_unit === null ? 'no price set' : `${rwf(p.price_per_unit)} per ${p.unit === 'KWH' ? 'kWh' : 'litre'}`;
  if (p.kind === 'charger') {
    return [name, connectorShort(p.connector_type), p.power_kw ? `${num(p.power_kw)} kW` : null, price]
      .filter(Boolean)
      .join(' · ');
  }
  return `${name} · ${price}`;
}

export function PointCard({
  point,
  now,
  prices,
  canManage,
  onReport,
  onStart,
  onEnd,
  onLog,
  tanks,
  meters,
  onSetIndex,
}: {
  point: Point;
  now: number;
  /** The station's prices in force by product, for a dual pump's second price. */
  prices?: Partial<Record<string, number | null>>;
  /**
   * The station's fuel tanks (GET /stock/:stationId/tank). A fuel pump shows the
   * litres left in its fuel's tank, which every pump of that fuel shares; without
   * them (an API from before tanks) it shows its own last reading.
   */
  tanks?: TankLevel[] | null;
  /**
   * The station's pump indexes (GET /pumps/meters). A fuel pump shows its index
   * for each fuel it sells; without them (an API from before indexes) it shows none.
   */
  meters?: PumpMeter[] | null;
  /** Opens "Set index", for managers, on a fuel pump whose indexes are known. */
  onSetIndex?: () => void;
  canManage: boolean;
  onReport: () => void;
  onStart: () => void;
  onEnd: () => void;
  onLog: () => void;
}) {
  const s = LIVE[point.status];
  const label = pointLabel(point.pump_number, point.product_type, point);
  const indexes = pumpMeters(point, meters);
  const menu = [
    ...(canManage && indexes && onSetIndex
      ? [{ key: 'index', label: 'Set index', icon: <Gauge size={16} aria-hidden />, onClick: onSetIndex }]
      : []),
    ...(canManage
      ? point.maintenance
        ? [{ key: 'end', label: 'Put back in service', icon: <CircleCheck size={16} aria-hidden />, onClick: onEnd }]
        : [
            {
              key: 'start',
              label: 'Take out for maintenance',
              icon: <Wrench size={16} aria-hidden />,
              onClick: onStart,
            },
          ]
      : []),
    { key: 'log', label: 'Maintenance log', icon: <ScrollText size={16} aria-hidden />, onClick: onLog },
  ];
  return (
    <article
      aria-label={label}
      className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface p-5"
    >
      <div className="flex items-center justify-between gap-3">
        {/* The name stays whole; a dual pump's two tags drop under it when the card is narrow. */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <h3 className="m-0 shrink-0 text-18 font-semibold whitespace-nowrap text-text">{label}</h3>
          <ProductTags types={pumpProducts(point)} />
        </div>
        <StatusChip tone={s.tone} icon={s.icon}>
          {s.label}
        </StatusChip>
      </div>
      <p className="m-0 mt-0.5 truncate text-13 text-text-muted">{pointMeta(point, prices)}</p>
      <div className="flex flex-col gap-1.5">
        <span className="type-overline text-text-muted">
          {point.kind === 'charger' ? 'Delivered today' : 'Dispensed today'}
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="font-mono text-30 leading-none font-medium tracking-n20 text-text">
            {one(point.today.quantity)}
          </span>
          <span className="text-14 font-medium text-text-secondary">{point.unit === 'KWH' ? 'kWh' : 'L'}</span>
        </span>
      </div>
      <dl className="m-0 grid grid-cols-3 gap-3 border-t border-border pt-3.5">
        {(
          [
            tankCell(point, tanks) ?? ['Totaliser', point.last_reading === null ? '—' : one(point.last_reading)],
            ['Revenue', num(point.today.revenue)],
            ['Last sale', lastSale(point.last_sale_at, now)],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-1">
            <dt className="font-mono text-10 font-medium tracking-p80 text-text-muted uppercase">{k}</dt>
            <dd className="m-0 truncate font-mono text-14 font-medium text-text">{v}</dd>
          </div>
        ))}
      </dl>
      {indexes ? (
        <dl aria-label={`${label} index`} className="m-0 flex flex-col gap-1.5 border-t border-border pt-3.5">
          <dt className="font-mono text-10 font-medium tracking-p80 text-text-muted uppercase">Index</dt>
          {indexes.map((m) => (
            <dd key={m.product} className="m-0 flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-13 text-text-secondary">
                <ProductDot product={m.product} />
                {stockName(m.product)}
              </span>
              <span className={cx('font-mono text-14 font-medium', m.reading === null ? 'text-text-muted' : 'text-text')}>
                {m.reading === null ? 'Not set' : formatIndex(m.reading)}
              </span>
            </dd>
          ))}
          {indexes.some((m) => m.in_use) ? (
            // The number is where the open shift started; the pump has moved on since.
            <dd className="m-0 text-12 text-text-muted">A shift is open on this pump. The index shown is where it started.</dd>
          ) : null}
        </dl>
      ) : null}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onReport}
          className={cx(
            'inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-13 font-medium text-link hover:underline',
            focusRing,
          )}
        >
          Open pump report <ArrowRight size={14} aria-hidden />
        </button>
        <Dropdown trigger={['click']} menu={{ items: menu }} placement="bottomRight">
          <button
            type="button"
            aria-label={`More for ${label}`}
            className={cx(
              // Overhangs the link's line rather than heightening it, as in the design.
              '-my-1.25 inline-flex size-7 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent text-text-muted hover:bg-surface-muted hover:text-text',
              focusRing,
            )}
          >
            <Ellipsis size={18} aria-hidden />
          </button>
        </Dropdown>
      </div>
    </article>
  );
}

/** A tank's litres as the card shows them: "1,980.0", "−12.0", or "Unknown" before it was read. */
export const tankText = (t: TankLevel | undefined) =>
  !t || t.level === null ? 'Unknown' : `${t.level < 0 ? '−' : ''}${one(Math.abs(t.level))}`;

/**
 * A fuel pump's "Tank" cell: the litres left in its fuel's tank, one line per
 * fuel on a dual pump. Null for a charger, or when the tanks are not known.
 */
export function tankCell(point: Point, tanks: TankLevel[] | null | undefined): readonly [string, ReactNode] | null {
  if (point.kind !== 'pump' || !tanks) return null;
  const fuels = pumpProducts(point).filter((p) => p === 'GASOLINE' || p === 'DIESEL');
  if (fuels.length === 0) return null;
  const find = (p: string) => tanks.find((t) => t.product === p);
  if (fuels.length === 1) return ['Tank', tankText(find(fuels[0]))] as const;
  return [
    'Tanks',
    <span key="tanks" className="flex flex-col gap-0.5">
      {fuels.map((p) => (
        <span key={p} className="flex items-center gap-1.5">
          <ProductDot product={p} />
          <span className="sr-only">{`${stockName(p)} `}</span>
          {tankText(find(p))}
        </span>
      ))}
    </span>,
  ] as const;
}

/** The fuels a pump is read by index for, in the usual order. */
const indexFuels = (point: Point): MeterProduct[] =>
  point.kind === 'pump' ? pumpProducts(point).filter((p): p is MeterProduct => p === 'GASOLINE' || p === 'DIESEL') : [];

/**
 * A fuel pump's index per fuel it sells, a fuel with none yet reading null.
 * Null for a charger, or when the station's indexes are not known.
 */
export function pumpMeters(point: Point, meters: PumpMeter[] | null | undefined): PumpMeter[] | null {
  const fuels = indexFuels(point);
  if (!meters || fuels.length === 0) return null;
  return fuels.map(
    (product) =>
      meters.find((m) => m.pump_id === point.id && m.product === product) ?? {
        pump_id: point.id,
        pump_number: point.pump_number,
        product,
        reading: null,
        read_at: null,
      },
  );
}

/** A closed maintenance banner stays closed until the point is taken out of service again. */
export const maintenanceKey = (p: Point) => `maintenance:${p.id}:${p.maintenance?.startedAt ?? ''}`;

/** One banner per point out of service: since when, who, why, and what it means for tonight. */
export function MaintenanceBanners({
  points,
  now,
  onLog,
  labelFor,
  isDismissed,
  onDismiss,
}: {
  points: Point[];
  now: number;
  onLog: () => void;
  /** A name other than "Charger 7": a connector of a connected charger is "Charger 1 · connector 2". */
  labelFor?: (p: Point) => string | null;
  /** Banners closed by key (see maintenanceKey); without onDismiss they cannot be closed. */
  isDismissed?: (key: string) => boolean;
  onDismiss?: (key: string) => void;
}) {
  const out = points.filter((p) => p.maintenance && !isDismissed?.(maintenanceKey(p)));
  return (
    <>
      {out.map((p) => (
        <Banner
          key={p.id}
          tone="warning"
          icon={Wrench}
          title={`${labelFor?.(p) ?? pointLabel(p.pump_number, p.product_type, p)} has been offline since ${sinceLabel(p.maintenance!.startedAt, now)}`}
          action={{ label: 'View maintenance log', onClick: onLog }}
          onDismiss={onDismiss ? () => onDismiss(maintenanceKey(p)) : undefined}
        >
          {`Taken out for maintenance${p.maintenance!.startedBy ? ` by ${p.maintenance!.startedBy}` : ''}: ${p.maintenance!.reason}. It shows as Offline in reconciliation until it is back in service.`}
        </Banner>
      ))}
    </>
  );
}

/* ---------------------------------------------------------------- Dialogs */

export function StartMaintenanceModal({
  point,
  onClose,
  onDone,
}: {
  point: Point | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const label = point ? pointLabel(point.pump_number, point.product_type, point) : '';
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!point) return;
    if (reason.trim().length < 3) return setProblem('Say what is wrong, so whoever fixes it knows.');
    setSaving(true);
    try {
      await startMaintenance(point.id, reason.trim());
      setReason('');
      onDone();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'It could not be taken out of service.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={point !== null}
      onCancel={onClose}
      title={`Take ${label} out for maintenance`}
      okText="Take out of service"
      onOk={() => submit()}
      confirmLoading={saving}
      destroyOnHidden
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <p className="m-0 mb-2 text-14 text-text-secondary">
          Attendants will not be able to record sales on it until it is put back in service.
        </p>
        <label htmlFor="mx-reason" className="text-13 font-medium text-text-secondary">
          What is wrong
        </label>
        <Input.TextArea
          id="mx-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Nozzle leaking; technician booked for Monday"
          autoSize={{ minRows: 2, maxRows: 5 }}
          maxLength={500}
          status={problem ? 'error' : undefined}
          aria-describedby={problem ? 'mx-problem' : undefined}
          autoFocus
        />
        {problem ? (
          <p id="mx-problem" className="m-0 text-12 text-danger">
            {problem}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

/**
 * "Set index": a fuel pump's current index, one field per fuel it sells, with an
 * optional reason. For the first setup, or a correction after the pump's counter
 * was changed. Mounted when opened, so it starts from the indexes known then.
 */
export function SetIndexModal({
  point,
  meters,
  onClose,
  onDone,
}: {
  point: Point;
  /** The pump's own indexes, as `pumpMeters` gives them. */
  meters: PumpMeter[];
  onClose: () => void;
  onDone: (saved: PumpMeter[]) => void;
}) {
  const [values, setValues] = useState<Partial<Record<MeterProduct, number | null>>>(() =>
    Object.fromEntries(meters.map((m) => [m.product, m.reading])),
  );
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const label = pointLabel(point.pump_number, point.product_type, point);
  // A fuel an open shift is reading cannot be set: the shift's closing index would replace it, and the API refuses (409).
  const busy = meters.filter((m) => m.in_use);
  // Only what was changed is sent, so a fuel left alone keeps the index its last shift closed at.
  const changed = meters.flatMap((m) => {
    const v = values[m.product];
    return typeof v === 'number' && v !== m.reading ? [{ product: m.product, reading: v }] : [];
  });
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (meters.some((m) => m.reading !== null && typeof values[m.product] !== 'number')) {
      return setProblem('Enter an index for each fuel, as the pump shows it.');
    }
    if (changed.length === 0) {
      return setProblem(
        meters.some((m) => m.reading !== null)
          ? 'Change an index to save it, or cancel.'
          : 'Enter the index the pump shows for at least one fuel.',
      );
    }
    setSaving(true);
    try {
      const saved = await setMeters(point.id, { meters: changed, ...(reason.trim() ? { reason: reason.trim() } : {}) });
      onDone(saved);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'The index could not be saved.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onCancel={onClose}
      title={`Set the index of ${label}`}
      okText="Save index"
      onOk={() => submit()}
      okButtonProps={{ disabled: busy.length === meters.length && meters.length > 0 }}
      confirmLoading={saving}
      destroyOnHidden
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <p className="m-0 text-14 text-text-secondary">
          The index is the pump&apos;s running total of litres for a fuel. The next shift opens from the index set here.
        </p>
        {problem ? <Banner tone="danger" title={problem} /> : null}
        {busy.length ? (
          <Banner tone="warning" title={`A shift is open on ${label}`}>
            {busy.length === meters.length
              ? 'Its index can be set once that shift ends.'
              : `The ${busy.map((m) => stockName(m.product).toLowerCase()).join(' and ')} index can be set once that shift ends.`}
          </Banner>
        ) : null}
        {meters.map((m, i) => {
          const id = `ix-${m.product.toLowerCase()}`;
          return (
            <div key={m.product} className="flex flex-col gap-2">
              <label htmlFor={id} className="flex items-center gap-2 text-13 font-medium text-text-secondary">
                <ProductDot product={m.product} />
                {`${stockName(m.product)} index`}
              </label>
              <InputNumber
                id={id}
                min={0}
                precision={2}
                step={0.01}
                controls={false}
                inputMode="decimal"
                value={values[m.product] ?? null}
                onChange={(v) => setValues((cur) => ({ ...cur, [m.product]: v }))}
                disabled={Boolean(m.in_use)}
                className="w-full"
                aria-describedby={`${id}-hint`}
                autoFocus={i === meters.findIndex((x) => !x.in_use)}
              />
              <p id={`${id}-hint`} className="m-0 text-12 text-text-muted">
                {m.in_use
                  ? `In use on an open shift${m.reading === null ? '' : `, which opened at ${formatIndex(m.reading)}`}.`
                  : m.reading === null
                  ? 'No index yet. Enter what the pump shows now.'
                  : `Now ${formatIndex(m.reading)}${m.read_at ? `, read ${sinceLabel(m.read_at)}` : ''}.`}
              </p>
            </div>
          );
        })}
        <div className="flex flex-col gap-2">
          <label htmlFor="ix-reason" className="text-13 font-medium text-text-secondary">
            Reason <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <Input.TextArea
            id="ix-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Counter replaced by the technician"
            autoSize={{ minRows: 2, maxRows: 4 }}
            maxLength={200}
          />
          <p className="m-0 text-12 text-text-muted">Kept in the audit log with who set it.</p>
        </div>
      </form>
    </Modal>
  );
}

export function EndMaintenanceModal({
  point,
  onClose,
  onDone,
}: {
  point: Point | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [resolution, setResolution] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const label = point ? pointLabel(point.pump_number, point.product_type, point) : '';
  const submit = async () => {
    if (!point) return;
    setSaving(true);
    try {
      await endMaintenance(point.id, resolution.trim() || undefined);
      setResolution('');
      onDone();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'It could not be put back in service.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={point !== null}
      onCancel={onClose}
      title={`Put ${label} back in service`}
      okText="Back in service"
      onOk={submit}
      confirmLoading={saving}
      destroyOnHidden
    >
      <div className="flex flex-col gap-2">
        {point?.maintenance ? (
          <p className="m-0 mb-2 text-14 text-text-secondary">
            Out since {sinceLabel(point.maintenance.startedAt)}: {point.maintenance.reason}
          </p>
        ) : null}
        <label htmlFor="mx-resolution" className="text-13 font-medium text-text-secondary">
          What was done <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <Input.TextArea
          id="mx-resolution"
          value={resolution}
          onChange={(e) => setResolution(e.target.value)}
          placeholder="Seal replaced and meter checked against the calibration can"
          autoSize={{ minRows: 2, maxRows: 5 }}
          maxLength={500}
        />
        {problem ? <p className="m-0 text-12 text-danger">{problem}</p> : null}
      </div>
    </Modal>
  );
}

export function MaintenanceLogDrawer({
  stationId,
  open,
  onClose,
}: {
  stationId: string;
  open: boolean;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Maintenance[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!open) return;
    let live = true;
    getLog(stationId)
      .then((r) => live && (setRows(r), setError(null)))
      .catch((err: Error) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [open, stationId, nonce]);
  return (
    <Drawer open={open} onClose={onClose} title="Maintenance log" size="large">
      {error && !rows ? (
        <PanelError message="The log could not be loaded." onRetry={() => setNonce((n) => n + 1)} />
      ) : !rows ? (
        <PanelSkeleton rows={5} />
      ) : rows.length === 0 ? (
        <p className="m-0 text-14 text-text-secondary">Nothing has been taken out for maintenance at this station.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {rows.map((m) => (
            <li key={m.id} className="flex flex-col gap-1.5 rounded-control border border-border p-4">
              <span className="flex items-center justify-between gap-2">
                <span className="text-14 font-semibold text-text">Pump {m.pumpNumber ?? '?'}</span>
                <StatusChip tone={m.endedAt ? 'success' : 'warning'} icon={m.endedAt ? CircleCheck : Wrench}>
                  {m.endedAt ? 'Back in service' : 'Out of service'}
                </StatusChip>
              </span>
              <span className="text-14 text-text">{m.reason}</span>
              <span className="text-12 text-text-muted">
                Out {sinceLabel(m.startedAt)}
                {m.startedBy ? ` by ${m.startedBy}` : ''}
                {m.endedAt ? ` · back ${sinceLabel(m.endedAt)}${m.endedBy ? ` by ${m.endedBy}` : ''}` : ''}
              </span>
              {m.resolution ? <span className="text-13 text-text-secondary">Done: {m.resolution}</span> : null}
            </li>
          ))}
        </ol>
      )}
    </Drawer>
  );
}

const PERIODS = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
];

/** The old "pump report", now one pump at a time: sales by day, summed in the database. */
export function PumpReportDrawer({ point, onClose }: { point: Point | null; onClose: () => void }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<{ key: string; series: PumpSeries | null; error: string | null } | null>(null);
  const key = point ? `${point.id}|${days}` : null;
  useEffect(() => {
    if (!point || !key) return;
    let live = true;
    const w = kigaliWindow({ days });
    getSeries(point.id, w.from, new Date().toISOString())
      .then((series) => live && setData({ key, series, error: null }))
      .catch((err: Error) => live && setData({ key, series: null, error: err.message }));
    return () => {
      live = false;
    };
  }, [point, days, key]);
  const current = data?.key === key ? data : null;
  const series = current?.series ?? null;
  const unit = point?.unit ?? 'L';
  const bars = useMemo(
    () =>
      (series?.days ?? []).map((d, i, all) => ({
        label:
          i % Math.ceil(all.length / 6) === 0
            ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
                new Date(`${d.day}T12:00:00Z`),
              )
            : null,
        name: new Intl.DateTimeFormat('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        }).format(new Date(`${d.day}T12:00:00Z`)),
        value: d.revenue,
        highlight: i === all.length - 1,
      })),
    [series],
  );
  const label = point ? pointLabel(point.pump_number, point.product_type, point) : '';
  return (
    <Drawer open={point !== null} onClose={onClose} title={`${label} report`} size="large">
      <div className="flex flex-col gap-5">
        <Segmented
          aria-label="Period"
          value={days}
          onChange={(v) => setDays(Number(v))}
          options={PERIODS}
          className="self-start"
        />
        {current?.error ? (
          <PanelError message="The report could not be loaded." onRetry={() => setData(null)} />
        ) : !series ? (
          <PanelSkeleton rows={6} />
        ) : (
          <>
            <dl className="m-0 grid grid-cols-3 gap-4 rounded-card bg-surface-muted px-5 py-3.5">
              {(
                [
                  ['Sales', num(series.totals.sales)],
                  ['Revenue', rwf(series.totals.revenue)],
                  [unit === 'KWH' ? 'Delivered' : 'Dispensed', formatMeter(series.totals.quantity, unit)],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex flex-col gap-1">
                  <dt className="font-mono text-10 font-medium tracking-p80 text-text-muted uppercase">{k}</dt>
                  <dd className="m-0 font-mono text-15 font-semibold text-text">{v}</dd>
                </div>
              ))}
            </dl>
            <BarChart
              bars={bars}
              format={rwf}
              summary={`${label}: revenue by day over ${days} days, ${rwf(series.totals.revenue)} in all.`}
            />
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  {['Day', 'Sales', unit === 'KWH' ? 'kWh' : 'Litres', 'Revenue RWF'].map((h, i) => (
                    <th
                      key={h}
                      scope="col"
                      className={cx(
                        'border-b border-border py-2 type-overline text-11 text-text-muted',
                        i ? 'text-right' : 'text-left',
                      )}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...series.days]
                  .reverse()
                  .filter((d) => d.sales > 0)
                  .map((d) => (
                    <tr key={d.day}>
                      <th scope="row" className="border-b border-border py-2 text-left text-13 font-normal text-text">
                        {new Intl.DateTimeFormat('en-GB', {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                          timeZone: 'UTC',
                        }).format(new Date(`${d.day}T12:00:00Z`))}
                      </th>
                      <td className="border-b border-border py-2 text-right font-mono text-13 text-text">
                        {num(d.sales)}
                      </td>
                      <td className="border-b border-border py-2 text-right font-mono text-13 text-text">
                        {one(d.quantity)}
                      </td>
                      <td className="border-b border-border py-2 text-right font-mono text-13 font-semibold text-text">
                        {num(d.revenue)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </Drawer>
  );
}

/** A new fuel pump sells both fuels unless someone says otherwise. */
export const DEFAULT_PUMP_PRODUCTS: ProductType[] = [...PUMP_PRODUCT_SETS[0]];

/**
 * "What it sells", for adding or editing a pump: the sets a pump can be set up with.
 * A new pump or a fuel pump sells fuel only, as a charger is added with Connect a
 * charger. `current` is what an existing pump sells today: a charger set up by hand
 * is offered EV charging, and keeps its own set listed, disabled, when that is no
 * longer offered (an EV · AC or DC ultra charger), so the field still says so.
 */
export function PumpProductField({
  id,
  value,
  onChange,
  current,
}: {
  id: string;
  value: readonly string[];
  onChange: (types: ProductType[]) => void;
  current?: PumpProductFields | null;
}) {
  const choices = pumpProductSetChoices(current ? pumpProducts(current) : null);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-13 font-medium text-text-secondary">
        What it sells
      </label>
      <Select
        id={id}
        value={productSetKey(value)}
        onChange={(key: string) => onChange(productSetFromKey(key))}
        options={choices.map((c) => ({
          value: productSetKey(c.types),
          label: c.sellable ? productSetName(c.types) : `${productSetName(c.types)} (no longer offered)`,
          disabled: !c.sellable,
        }))}
      />
      {value.length > 1 ? (
        <p className="m-0 text-12 text-text-muted">
          Each fuel has its own index on the pump, so attendants read one per fuel.
        </p>
      ) : null}
    </div>
  );
}

/**
 * "Add a pump": a fuel pump, with its number and what it sells. An EV charger is
 * not added here: it comes in with Connect a charger, so it reports its own meter.
 */
export function AddPointModal({
  stationId,
  open,
  onClose,
  onDone,
  onConnectCharger,
}: {
  stationId: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  /** Switches to "Connect a charger", for those who may connect one. */
  onConnectCharger?: () => void;
}) {
  const [number, setNumber] = useState<number | null>(null);
  const [product, setProduct] = useState<ProductType[]>(DEFAULT_PUMP_PRODUCTS);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    nextNumber(stationId)
      .then((n) => live && setNumber((cur) => cur ?? n))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open, stationId]);

  const submit = async () => {
    if (!number || number < 1) return setProblem('Give it a number of 1 or more, as painted on the forecourt.');
    setSaving(true);
    try {
      await addPoint({ station_id: stationId, pump_number: number, product_types: product });
      setNumber(null);
      setProblem('');
      onDone();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'It could not be added.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="Add a pump"
      okText="Add pump"
      onOk={submit}
      confirmLoading={saving}
      destroyOnHidden
    >
      <div className="flex flex-col gap-4">
        {problem ? <Banner tone="danger" title={problem} /> : null}
        <PumpProductField id="pt-product" value={product} onChange={setProduct} />
        <div className="flex flex-col gap-2">
          <label htmlFor="pt-number" className="text-13 font-medium text-text-secondary">
            Number
          </label>
          <InputNumber
            id="pt-number"
            min={1}
            max={99}
            value={number}
            onChange={(v) => setNumber(v)}
            className="w-full"
          />
          <p className="m-0 text-12 text-text-muted">
            Pumps and chargers share one numbering at a station, as attendants pick them by it.
          </p>
        </div>
        <p className="m-0 text-13 text-text-secondary">
          An EV charger is added with{' '}
          {onConnectCharger ? (
            <button
              type="button"
              onClick={onConnectCharger}
              className={cx(
                'cursor-pointer border-0 bg-transparent p-0 text-13 font-medium text-link hover:underline',
                focusRing,
              )}
            >
              Connect a charger
            </button>
          ) : (
            <span className="font-medium text-text">Connect a charger</span>
          )}
          , so it reports its own meter.
        </p>
      </div>
    </Modal>
  );
}
