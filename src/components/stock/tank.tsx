'use client';

import { useState, type FormEvent } from 'react';
import { CirclePause, ClipboardCheck, Gauge, Truck, X } from 'lucide-react';
import { Banner, Button, SidePanel, StatusChip, TextField, type StatusTone } from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatMeter } from '@/lib/product-types';
import {
  NOTE_MAX,
  REASON_MAX,
  cancelRestock,
  checkReading,
  checkReason,
  checkRestockDelivery,
  levelQty,
  noteGapText,
  parseQuantity,
  recordRestockDelivery,
  recordRestockReading,
  signedQty,
  sinceText,
  sourceLabel,
  startRestock,
  stockName,
  stockSubline,
  type OpenRestock,
  type Problems,
  type Restock,
  type RestockDeliveryDraft,
  type RestockStatus,
  type StockLevel,
  type TankLevel,
} from './data';
import { DeliveryDetails, DrawerFooter, ProductDot, stamp } from './views';

const one = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/* ----------------------------------------------------------------- Card */

/**
 * One fuel's tank: the litres left in it now, from the last reading with the
 * deliveries and sales since, and its restock. Every pump of the fuel shows
 * this same figure.
 */
export function TankCard({
  tank,
  lastDelivery,
  canRecord,
  now,
  onCount,
  onPause,
  onDelivery,
  onReading,
  onCancel,
}: {
  tank: TankLevel;
  /** From the stock levels, when they loaded. */
  lastDelivery?: StockLevel['last_delivery'];
  canRecord: boolean;
  /** For "since 14:05" today, or with the day before today. */
  now: number;
  onCount: () => void;
  onPause: () => void;
  onDelivery: (restock: OpenRestock) => void;
  onReading: (restock: OpenRestock) => void;
  onCancel: (restock: OpenRestock) => void;
}) {
  const name = stockName(tank.product);
  const known = tank.level !== null && tank.last_reading !== null;
  const negative = known && (tank.level as number) < 0;
  const restock = tank.restock;
  const read = tank.last_reading;

  return (
    <article
      aria-label={`${name} tank`}
      className="flex min-w-0 flex-col gap-4.5 rounded-card border border-border bg-surface p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="m-0 flex items-center gap-2 text-18 font-semibold text-text">
            <ProductDot product={tank.product} className="size-2.5" />
            {name}
          </h3>
          <p className="m-0 text-13 text-text-muted">{stockSubline(tank.product)}, one tank for all its pumps</p>
        </div>
        {restock?.status === 'paused' ? (
          <StatusChip tone="warning" icon={CirclePause}>
            Sales paused
          </StatusChip>
        ) : restock?.status === 'awaiting_reading' ? (
          <StatusChip tone="info" icon={Gauge}>
            Needs a reading
          </StatusChip>
        ) : negative ? (
          <StatusChip tone="danger">Below zero</StatusChip>
        ) : !known ? (
          <StatusChip tone="neutral">Not read</StatusChip>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="type-overline text-text-muted">In the tank</span>
        {known ? (
          <span className="flex items-baseline gap-1.5">
            <span
              className={cx(
                'font-mono text-30 leading-none font-medium tracking-n20',
                negative ? 'text-danger' : 'text-text',
              )}
            >
              {negative ? '−' : ''}
              {one(Math.abs(tank.level as number))}
            </span>
            <span className="text-14 font-medium text-text-secondary">L</span>
          </span>
        ) : (
          <span className="text-22 leading-none font-semibold text-text-secondary">Unknown</span>
        )}
      </div>

      {known && read ? (
        <dl className="m-0 flex flex-col gap-2 border-t border-border pt-3.5">
          {(
            [
              [`Read ${stamp(read.occurred_at)} · ${sourceLabel(read.source)}`, levelQty(read.quantity, 'L')],
              ['Delivered since', signedQty(tank.delivered_since_reading ?? 0, 'L')],
              ['Sold since', signedQty(-(tank.sold_since_reading ?? 0), 'L')],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3">
              <dt className="min-w-0 truncate text-13 text-text-secondary" title={k}>
                {k}
              </dt>
              <dd className="m-0 font-mono text-13 font-medium whitespace-nowrap text-text">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="m-0 -mt-1.5 text-13 text-text-secondary">
            No reading yet, so the level is unknown. The first shift reading or a stock count sets it.
          </p>
          {canRecord && !restock ? (
            <Button icon={ClipboardCheck} onClick={onCount}>
              Record a stock count
            </Button>
          ) : null}
        </div>
      )}

      <RestockBlock
        product={tank.product}
        restock={restock}
        canRecord={canRecord}
        now={now}
        onPause={onPause}
        onDelivery={onDelivery}
        onReading={onReading}
        onCancel={onCancel}
      />

      {lastDelivery !== undefined ? (
        <div className="mt-auto flex flex-col gap-1 border-t border-border pt-3.5">
          <span className="font-mono text-10 font-medium tracking-p80 text-text-muted uppercase">Last delivery</span>
          <span className="text-13 text-text">
            {lastDelivery
              ? [stamp(lastDelivery.occurred_at), formatMeter(lastDelivery.quantity, 'L'), lastDelivery.supplier]
                  .filter(Boolean)
                  .join(' · ')
              : 'None recorded'}
          </span>
        </div>
      ) : null}
    </article>
  );
}

/** The card's restock part: the way to pause for a tanker, or where an open restock stands and its next step. */
function RestockBlock({
  product,
  restock,
  canRecord,
  now,
  onPause,
  onDelivery,
  onReading,
  onCancel,
}: {
  product: TankLevel['product'];
  restock: OpenRestock | null;
  canRecord: boolean;
  now: number;
  onPause: () => void;
  onDelivery: (restock: OpenRestock) => void;
  onReading: (restock: OpenRestock) => void;
  onCancel: (restock: OpenRestock) => void;
}) {
  const name = stockName(product);
  if (!restock) {
    return canRecord ? (
      <div className="flex flex-col items-start gap-2 border-t border-border pt-3.5">
        <Button icon={CirclePause} onClick={onPause}>
          Pause for restock
        </Button>
        <p className="m-0 text-12 text-text-muted">
          When a tanker arrives. {name} sales stop until the new reading is recorded.
        </p>
      </div>
    ) : null;
  }
  const paused = restock.status === 'paused';
  return (
    <section
      aria-label={`${name} restock`}
      className={cx(
        'flex flex-col gap-3 rounded-control px-4 py-3',
        paused ? 'bg-warning-tint' : 'bg-info-tint',
      )}
    >
      <div className="flex flex-col gap-0.5">
        <p className={cx('m-0 text-14 font-semibold', paused ? 'text-warning' : 'text-info')}>
          {paused
            ? `${name} sales paused for restock ${sinceText(restock.started_at, now)}`
            : 'Waiting for the new reading from an attendant'}
        </p>
        <p className="m-0 text-13 text-text-secondary">
          {paused
            ? `Reading before the tanker: ${formatMeter(restock.reading_before, 'L')}. Record the delivery when the tanker is done.`
            : `${formatMeter(restock.delivered_quantity ?? 0, 'L')} delivered. ${name} sales start again once the tank is read.`}
        </p>
      </div>
      {canRecord ? (
        <div className="flex flex-wrap gap-2">
          {paused ? (
            <>
              <Button kind="primary" icon={Truck} onClick={() => onDelivery(restock)}>
                Record delivery
              </Button>
              <Button kind="ghost" icon={X} onClick={() => onCancel(restock)}>
                Cancel restock
              </Button>
            </>
          ) : (
            <Button kind="primary" icon={Gauge} onClick={() => onReading(restock)}>
              Record reading
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}

/* ---------------------------------------------------------------- Forms */

/** "Pause for restock": the reading before the tanker. Sales of the fuel stop at once. */
export function PauseRestockDrawer({
  stationId,
  product,
  onClose,
  onDone,
}: {
  stationId: string;
  product: TankLevel['product'];
  onClose: () => void;
  onDone: (restock: Restock) => void;
}) {
  const [raw, setRaw] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | undefined>();
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const name = stockName(product);
  const other = product === 'GASOLINE' ? 'Diesel' : 'Gasoline';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { problem: p, reading } = checkReading(raw);
    setProblem(p);
    if (reading === null) return;
    setFailure('');
    setSaving(true);
    try {
      onDone(
        await startRestock({
          station_id: stationId,
          product,
          reading_before: reading,
          ...(note.trim() ? { note: note.trim() } : {}),
        }),
      );
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'The restock could not be started.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      title={`Pause ${name.toLowerCase()} for restock`}
      description={`${name} sales at this station stop until the new tank reading is recorded. ${other} and EV charging carry on.`}
      footer={
        <DrawerFooter form="restock-pause" label="Pause sales" icon={CirclePause} saving={saving} onClose={onClose} />
      }
    >
      <form id="restock-pause" onSubmit={submit} noValidate className="flex flex-col gap-5.5">
        {failure ? <Banner tone="danger" title={failure} /> : null}
        <TextField
          label="Tank reading before the tanker, litres"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          error={problem}
          hint="What the pump screen shows now. Enter 0 if the tank is empty."
          inputMode="decimal"
          mono
          autoFocus
          autoComplete="off"
        />
        <TextField
          label="Note · optional"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="For example: tanker from Kigali depot"
          maxLength={NOTE_MAX}
          autoComplete="off"
        />
      </form>
    </SidePanel>
  );
}

/** "Record delivery" for a restock: what the tanker's note says. Sales stay paused until the reading after it. */
export function RestockDeliveryDrawer({
  product,
  restock,
  onClose,
  onDone,
}: {
  product: TankLevel['product'];
  restock: OpenRestock;
  onClose: () => void;
  onDone: (restock: Restock) => void;
}) {
  const [draft, setDraft] = useState<RestockDeliveryDraft>({ quantity: '', supplier: '', reference: '', cost: '', note: '' });
  const [problems, setProblems] = useState<Problems>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<RestockDeliveryDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const name = stockName(product);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const checked = checkRestockDelivery(draft);
    setProblems(checked.problems);
    if (!checked.body) return;
    setFailure('');
    setSaving(true);
    try {
      onDone(await recordRestockDelivery(restock.id, checked.body));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'The delivery could not be recorded.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      title={`Record ${name.toLowerCase()} delivery`}
      description={`The litres on the tanker's delivery note. ${name} sales stay paused until the tank is read again, so the real amount that went in is known.`}
      footer={<DrawerFooter form="restock-delivery" label="Record delivery" icon={Truck} saving={saving} onClose={onClose} />}
    >
      <form id="restock-delivery" onSubmit={submit} noValidate className="flex flex-col gap-5.5">
        {failure ? <Banner tone="danger" title={failure} /> : null}
        <p className="m-0 text-13 text-text-secondary">
          Reading before the tanker: <span className="font-mono text-text">{formatMeter(restock.reading_before, 'L')}</span>
        </p>
        <TextField
          label="Litres on the delivery note"
          value={draft.quantity}
          onChange={(e) => set({ quantity: e.target.value })}
          error={problems.quantity}
          inputMode="decimal"
          mono
          autoFocus
          autoComplete="off"
        />
        <DeliveryDetails draft={draft} unit="L" problems={problems} onChange={set} />
      </form>
    </SidePanel>
  );
}

/** "Record reading": the tank after the delivery. It ends the restock and sales start again. */
export function RestockReadingDrawer({
  product,
  restock,
  onClose,
  onDone,
}: {
  product: TankLevel['product'];
  restock: OpenRestock;
  onClose: () => void;
  onDone: (restock: Restock) => void;
}) {
  const [raw, setRaw] = useState('');
  const [problem, setProblem] = useState<string | undefined>();
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const name = stockName(product);
  const typed = parseQuantity(raw);
  const received = typed !== null && !Number.isNaN(typed) ? typed - restock.reading_before : null;
  const against = received !== null && restock.delivered_quantity !== null ? received - restock.delivered_quantity : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { problem: p, reading } = checkReading(raw);
    setProblem(p);
    if (reading === null) return;
    setFailure('');
    setSaving(true);
    try {
      onDone(await recordRestockReading(restock.id, reading));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'The reading could not be recorded.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      title={`Record the new ${name.toLowerCase()} reading`}
      description={`Usually an attendant on shift records it in the app. Recording it here ends the restock and ${name.toLowerCase()} sales start again.`}
      footer={<DrawerFooter form="restock-reading" label="Record reading" icon={Gauge} saving={saving} onClose={onClose} />}
    >
      <form id="restock-reading" onSubmit={submit} noValidate className="flex flex-col gap-5.5">
        {failure ? <Banner tone="danger" title={failure} /> : null}
        <dl className="m-0 flex flex-col gap-2">
          {(
            [
              ['Before the tanker', formatMeter(restock.reading_before, 'L')],
              ['On the delivery note', restock.delivered_quantity === null ? 'Not recorded' : formatMeter(restock.delivered_quantity, 'L')],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3">
              <dt className="text-13 text-text-secondary">{k}</dt>
              <dd className="m-0 font-mono text-13 font-medium text-text">{v}</dd>
            </div>
          ))}
        </dl>
        <TextField
          label="Tank reading now, litres"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          error={problem}
          hint={
            <span aria-live="polite">
              {received === null
                ? 'What the pump screen shows after the delivery.'
                : `${formatMeter(received, 'L')} went in${against === null ? '' : `: ${noteGapText(against, true)}`}.`}
            </span>
          }
          inputMode="decimal"
          mono
          autoFocus
          autoComplete="off"
        />
      </form>
    </SidePanel>
  );
}

/** "Cancel restock": no tanker after all. Only while paused; sales start again. */
export function CancelRestockDrawer({
  product,
  restock,
  onClose,
  onDone,
}: {
  product: TankLevel['product'];
  restock: OpenRestock;
  onClose: () => void;
  onDone: (restock: Restock) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const name = stockName(product);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = checkReason(reason);
    if (problem) return setError(problem);
    setError(undefined);
    setSaving(true);
    try {
      onDone(await cancelRestock(restock.id, reason.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The restock could not be cancelled.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <SidePanel
      open
      onClose={onClose}
      title="Cancel this restock"
      description={`${name} sales start again at once. Your reason is kept with the record.`}
      footer={
        <DrawerFooter form="restock-cancel" label="Cancel restock" icon={X} kind="danger" saving={saving} onClose={onClose} />
      }
    >
      <form id="restock-cancel" onSubmit={submit} noValidate className="flex flex-col gap-5.5">
        <TextField
          label="Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={error}
          hint="For example: the tanker did not come today."
          maxLength={REASON_MAX}
          autoFocus
          autoComplete="off"
        />
      </form>
    </SidePanel>
  );
}

/* -------------------------------------------------------------- History */

const STATUS: Record<RestockStatus, { label: string; tone: StatusTone }> = {
  paused: { label: 'Sales paused', tone: 'warning' },
  awaiting_reading: { label: 'Needs a reading', tone: 'info' },
  done: { label: 'Done', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

const head = 'px-1.5 py-2.5 text-left type-overline text-11 font-medium text-text-muted first:pl-5 last:pr-5';
const cell = 'border-t border-border px-1.5 py-3 align-top first:pl-5 last:pr-5';
const none = <span className="text-text-muted">—</span>;
const qty = (n: number | null) => (n === null ? none : formatMeter(n, 'L'));

/**
 * Restocks, newest first: the tank before the tanker, what the delivery note
 * says, the tank after it, and what really went in against the note.
 */
export function RestocksTable({ rows }: { rows: Restock[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-220 border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            {['Started', 'Product', 'Status'].map((h) => (
              <th key={h} scope="col" className={cx(head, 'whitespace-nowrap')}>
                {h}
              </th>
            ))}
            {['Before', 'Delivered (note)', 'After', 'Received', 'Against the note'].map((h) => (
              <th key={h} scope="col" className={cx(head, 'text-right whitespace-nowrap')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const s = STATUS[r.status] ?? STATUS.done;
            const short = r.note_difference !== null && r.note_difference <= -0.05;
            return (
              <tr key={r.id}>
                <td className={cx(cell, 'text-14 whitespace-nowrap text-text')}>
                  {stamp(r.started_at)}
                  {r.started_by_name ? <p className="m-0 mt-1 text-12 text-text-muted">{r.started_by_name}</p> : null}
                </td>
                <td className={cell}>
                  <span className="flex items-center gap-2 text-14 whitespace-nowrap text-text">
                    <ProductDot product={r.product} />
                    {stockName(r.product)}
                  </span>
                </td>
                <td className={cell}>
                  <StatusChip tone={s.tone}>{s.label}</StatusChip>
                  {r.status === 'cancelled' && r.cancel_reason ? (
                    <p className="m-0 mt-1 max-w-44 text-12 text-text-muted">{r.cancel_reason}</p>
                  ) : null}
                </td>
                <td className={cx(cell, 'text-right font-mono text-13 whitespace-nowrap text-text')}>
                  {formatMeter(r.reading_before, 'L')}
                </td>
                <td className={cx(cell, 'text-right whitespace-nowrap')}>
                  <span className="block font-mono text-13 text-text">{qty(r.delivered_quantity)}</span>
                  {r.supplier || r.reference ? (
                    <span className="block text-12 text-text-muted">
                      {[r.supplier, r.reference].filter(Boolean).join(' · ')}
                    </span>
                  ) : null}
                </td>
                <td className={cx(cell, 'text-right font-mono text-13 whitespace-nowrap text-text')}>
                  {qty(r.reading_after)}
                </td>
                <td className={cx(cell, 'text-right font-mono text-13 font-semibold whitespace-nowrap text-text')}>
                  {qty(r.received)}
                </td>
                <td
                  className={cx(
                    cell,
                    'text-right text-13 font-medium whitespace-nowrap',
                    short ? 'text-danger' : 'text-text-secondary',
                  )}
                >
                  {r.note_difference === null ? none : noteGapText(r.note_difference)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
