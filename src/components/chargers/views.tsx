'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { InputNumber, Segmented, Select } from 'antd';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleCheck,
  CirclePlay,
  CircleStop,
  Copy,
  FileText,
  Gauge,
  KeyRound,
  LockOpen,
  Plus,
  PlugZap,
  Power,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { Banner, Button, RowMenu, SidePanel, StatusChip, TextField, Toggle, focusRing, type RowMenuItem } from '@/components/ui';
import { PanelError, PanelSkeleton } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import type { Point } from '@/components/pumps/data';
import { cx } from '@/lib/cx';
import { connectorShort, formatMeter, pointLabel } from '@/lib/product-types';
import {
  DC_CONNECTOR_TYPES,
  MAX_CONNECTORS,
  MESSAGE_TYPE,
  NAME_MAX,
  addChargePoint,
  ago,
  chargerProductName,
  chargingActionOf,
  chargingLabel,
  chargingOutcome,
  checkCharger,
  commandFailure,
  commandLabel,
  configurationOf,
  connectorLine,
  connectorLook,
  firstConnectors,
  freeNumber,
  getMessages,
  kigaliExact,
  linkable,
  logTime,
  newConnector,
  onlineOf,
  payloadText,
  renameChargePoint,
  replyOutcome,
  retireChargePoint,
  setAllowNoPassword,
  rotatePassword,
  sendCharging,
  sendCommand,
  statusOf,
  type ChargePoint,
  type ChargerCommand,
  type ChargingAction,
  type ChargerDraft,
  type ChargerGroup,
  type ChargerProblems,
  type ChargerProduct,
  type ConfigurationKey,
  type Connection,
  type ConnectorDraft,
  type ConnectorProblems,
  type OcppMessage,
} from './data';
import { SessionNow, SessionsSection } from './sessions';

const overline = 'font-mono text-10 font-medium tracking-p80 text-text-muted uppercase';
const fieldLabel = 'text-13 font-medium text-text-secondary';
const linkButton = cx(
  'inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-13 font-medium text-link hover:underline',
  focusRing,
);

/** "Online", "Offline" or "Retired", always as a word beside its dot. */
export function OnlineDot({ charger }: { charger: Pick<ChargePoint, 'status' | 'connected'> }) {
  const o = onlineOf(charger);
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-13 font-medium whitespace-nowrap text-text">
      <span aria-hidden className={cx('size-2 shrink-0 rounded-full', o.dot)} />
      {o.word}
    </span>
  );
}

/** "2 min ago", with the exact Kigali time on hover. */
function Ago({ iso, now, never = 'Never' }: { iso: string | null; now: number; never?: string }) {
  if (!iso) return <>{never}</>;
  return (
    <time dateTime={iso} title={`${kigaliExact(iso)}, Kigali time`}>
      {ago(iso, now)}
    </time>
  );
}

/* ------------------------------------------------------------------ Card */

/**
 * One OCPP charger on the Pumps and chargers page: whether it is online, when
 * it was last heard from, and each connector with what the charger says about
 * it and the charge on it, live while it charges and with the amount to collect
 * once it finishes. A connector's sales stay on its own numbered pump row, so
 * its report and maintenance are in its menu.
 */
export function ChargerCard({
  group,
  now,
  canManage,
  onOpen,
  onReport,
  onStart,
  onEnd,
  onLog,
}: {
  group: ChargerGroup;
  now: number;
  canManage: boolean;
  onOpen: () => void;
  onReport: (p: Point) => void;
  onStart: (p: Point) => void;
  onEnd: (p: Point) => void;
  onLog: () => void;
}) {
  const cp = group.charger;
  const live = cp.status === 'active';
  const whole = cp.ocpp_status === 'Faulted' || cp.ocpp_status === 'Unavailable' ? statusOf(cp.ocpp_status, cp.ocpp_error_code) : null;
  const connectors = [...cp.connectors].sort((a, b) => a.connector_id - b.connector_id);
  return (
    <article aria-label={cp.name} className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="m-0 truncate text-18 font-semibold text-text">{cp.name}</h3>
          <p className="m-0 truncate font-mono text-12 text-text-muted">{cp.ocpp_identity}</p>
        </div>
        <OnlineDot charger={cp} />
      </div>
      {live && cp.connected && whole ? (
        <StatusChip tone={whole.tone} icon={whole.icon} className="self-start">
          {`Whole charger: ${whole.label}`}
        </StatusChip>
      ) : null}
      {live && cp.allow_no_password ? (
        <StatusChip tone="warning" icon={ShieldAlert} className="self-start">
          No password needed (testing)
        </StatusChip>
      ) : null}
      <dl className="m-0 grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <dt className={overline}>Last seen</dt>
          <dd className="m-0 truncate text-14 font-medium text-text">
            <Ago iso={cp.last_seen_at} now={now} never="Not connected yet" />
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <dt className={overline}>Firmware</dt>
          <dd className="m-0 truncate font-mono text-14 font-medium text-text">{cp.firmware_version ?? 'Not reported'}</dd>
        </div>
      </dl>
      {connectors.length ? (
        <ul aria-label={`Connectors of ${cp.name}`} className="m-0 flex list-none flex-col border-t border-border p-0">
          {connectors.map((c) => {
            const row = group.rows.get(c.pump_id) ?? null;
            const s = connectorLook(c, live && cp.connected, Boolean(row?.maintenance));
            const label = `connector ${c.connector_id}`;
            const menu: RowMenuItem[] = row
              ? [
                  { key: 'report', label: 'Open report', icon: FileText, onClick: () => onReport(row) },
                  ...(canManage
                    ? [
                        row.maintenance
                          ? { key: 'end', label: 'Put back in service', icon: CircleCheck, onClick: () => onEnd(row) }
                          : { key: 'start', label: 'Take out for maintenance', icon: Wrench, onClick: () => onStart(row) },
                      ]
                    : []),
                  { key: 'log', label: 'Maintenance log', icon: ScrollText, onClick: onLog },
                ]
              : [];
            return (
              <li key={c.connector_id} className="flex flex-col gap-1 border-b border-border py-3 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-14 font-medium text-text">{connectorLine(c)}</span>
                  <StatusChip tone={s.tone} icon={s.icon}>
                    {s.label}
                  </StatusChip>
                </div>
                {live ? <SessionNow session={c.session} /> : null}
                <div className="flex min-h-8 items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-12 text-text-muted">
                    {`Number ${c.pump_number}${row ? ` · ${formatMeter(row.today.quantity, 'KWH')} today` : ''}`}
                  </span>
                  {menu.length ? <RowMenu label={`More for ${label} of ${cp.name}`} items={menu} /> : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 border-t border-border pt-3.5 text-13 text-text-muted">No connectors.</p>
      )}
      <div className="mt-auto flex items-center">
        <button type="button" onClick={onOpen} className={linkButton}>
          Open charger details<span className="sr-only">{` for ${cp.name}`}</span> <ArrowRight size={14} aria-hidden />
        </button>
      </div>
    </article>
  );
}

/* ------------------------------------------------------ Connection settings */

/** One value to put into the charger, with its copy button and a visible "Copied". */
function CopyValue({ label, value, copyLabel }: { label: string; value: string; copyLabel: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = (next: 'copied' | 'failed') => {
    setState(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 4000);
  };
  const copy = () => {
    if (!navigator.clipboard) return show('failed');
    navigator.clipboard.writeText(value).then(
      () => show('copied'),
      () => show('failed'),
    );
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className={fieldLabel}>{label}</span>
        <Button kind="ghost" icon={state === 'copied' ? Check : Copy} onClick={copy}>
          {state === 'copied' ? 'Copied' : copyLabel}
        </Button>
      </div>
      <code className="block rounded-control border border-border bg-surface-muted px-3 py-2.5 font-mono text-14 break-all text-text">
        {value}
      </code>
      <p aria-live="polite" className={cx('m-0 text-12', state === 'failed' ? 'text-danger' : 'text-success')}>
        {state === 'copied' ? `${label} copied.` : state === 'failed' ? 'It could not be copied. Select the text and copy it.' : ''}
      </p>
    </div>
  );
}

/**
 * What goes into the charger's OCPP settings: the URL, the charge point ID and
 * the password, which the API gives once and never again.
 */
export function ConnectionSettings({ connection }: { connection: Connection }) {
  const full = `${connection.url.replace(/\/+$/, '')}/${connection.charge_point_id}`;
  return (
    <section aria-label="Connection settings" className="flex flex-col gap-4">
      <h3 className="m-0 text-15 font-semibold text-text">Connection settings</h3>
      <Banner tone="warning" title="This password is shown once. Copy it into the charger’s settings now." />
      <CopyValue label="URL" value={connection.url} copyLabel="Copy URL" />
      <CopyValue label="Charge point ID" value={connection.charge_point_id} copyLabel="Copy charge point ID" />
      <CopyValue label="Password" value={connection.password} copyLabel="Copy password" />
      <div className="flex flex-col gap-2">
        <h4 className="m-0 text-14 font-semibold text-text">In the charger’s settings</h4>
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-13 leading-[1.5] text-text-secondary">
          <li>
            Open the OCPP or central system settings and set the server URL to the URL above. Most chargers add the
            charge point ID at the end themselves; if yours asks for the full address, use{' '}
            <span className="font-mono break-all text-text">{full}</span>.
          </li>
          <li>Set the charge point ID exactly as shown above.</li>
          <li>Choose Basic Auth: the user name is the charge point ID, the password is the one above.</li>
          <li>Set the protocol to OCPP 1.6J (subprotocol ocpp1.6), save, and restart the charger.</li>
          <li>Once it connects, it shows as Online on this page.</li>
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Add a charger */

const PRODUCT_CHOICES: Array<{ value: ChargerProduct; label: string }> = [
  { value: 'EV_DC_FAST', label: 'DC fast' },
  { value: 'EV_DC_ULTRA', label: 'DC ultra' },
];

/** "Charger 5 · DC fast · CCS2 · 60 kW", for the list of chargers already set up. */
const linkLabel = (p: Point) =>
  [
    pointLabel(p.pump_number, p.product_type),
    chargerProductName(p.product_type),
    connectorShort(p.connector_type) || null,
    p.power_kw ? `${p.power_kw} kW` : null,
  ]
    .filter(Boolean)
    .join(' · ');

function Note({ id, error, children }: { id: string; error?: string; children?: ReactNode }) {
  if (!error && !children) return null;
  return (
    <p id={id} className={cx('m-0 text-12', error ? 'text-danger' : 'text-text-muted')}>
      {error ?? children}
    </p>
  );
}

function ConnectorRow({
  index,
  row,
  rows,
  spare,
  problems,
  canRemove,
  onMode,
  onChange,
  onRemove,
}: {
  index: number;
  row: ConnectorDraft;
  rows: ConnectorDraft[];
  spare: Point[];
  problems: ConnectorProblems;
  canRemove: boolean;
  onMode: (mode: ConnectorDraft['mode']) => void;
  onChange: (patch: Partial<ConnectorDraft>) => void;
  onRemove: () => void;
}) {
  const id = `charger-c${row.key}`;
  const title = `Connector ${index + 1}`;
  const chosenElsewhere = new Set(rows.filter((r) => r.key !== row.key && r.mode === 'existing').map((r) => r.pumpId));
  return (
    <div role="group" aria-labelledby={`${id}-title`} className="flex flex-col gap-3.5 rounded-control border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <span id={`${id}-title`} className="text-14 font-semibold text-text">
          {title}
        </span>
        {canRemove ? (
          <Button kind="ghost" icon={Trash2} onClick={onRemove} aria-label={`Remove ${title.toLowerCase()}`}>
            Remove
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <span id={`${id}-mode`} className={fieldLabel}>
          What it is
        </span>
        <Segmented<ConnectorDraft['mode']>
          aria-labelledby={`${id}-mode`}
          block
          value={row.mode}
          onChange={onMode}
          options={[
            { value: 'existing', label: 'Existing charger', disabled: spare.length === 0 },
            { value: 'new', label: 'New connector' },
          ]}
        />
        {spare.length === 0 ? (
          <p className="m-0 text-12 text-text-muted">No charger here was set up by hand, so each connector is new.</p>
        ) : null}
      </div>
      {row.mode === 'existing' ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-pump`} className={fieldLabel}>
            Charger at this station
          </label>
          <Select
            id={`${id}-pump`}
            value={row.pumpId ?? undefined}
            placeholder="Choose a charger"
            onChange={(v: string) => onChange({ pumpId: v })}
            status={problems.pump ? 'error' : undefined}
            aria-describedby={`${id}-pump-note`}
            options={spare.map((p) => ({ value: p.id, label: linkLabel(p), disabled: chosenElsewhere.has(p.id) }))}
          />
          <Note id={`${id}-pump-note`} error={problems.pump}>
            It keeps its number, sales and readings.
          </Note>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-number`} className={fieldLabel}>
                Number
              </label>
              <InputNumber
                id={`${id}-number`}
                min={1}
                max={99}
                precision={0}
                value={row.number}
                onChange={(v) => onChange({ number: v })}
                status={problems.number ? 'error' : undefined}
                aria-describedby={`${id}-number-note`}
                className="w-full"
              />
              <Note id={`${id}-number-note`} error={problems.number}>
                Attendants pick it by this number.
              </Note>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-power`} className={fieldLabel}>
                Power (kW)
              </label>
              <InputNumber
                id={`${id}-power`}
                min={1}
                max={1000}
                value={row.power}
                onChange={(v) => onChange({ power: v })}
                status={problems.power ? 'error' : undefined}
                aria-describedby={problems.power ? `${id}-power-note` : undefined}
                className="w-full"
              />
              <Note id={`${id}-power-note`} error={problems.power} />
            </div>
          </div>
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span id={`${id}-product`} className={fieldLabel}>
                Sells
              </span>
              <Segmented<ChargerProduct>
                aria-labelledby={`${id}-product`}
                block
                value={row.product}
                onChange={(product) => onChange({ product })}
                options={PRODUCT_CHOICES}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-type`} className={fieldLabel}>
                Connector type
              </label>
              <Select
                id={`${id}-type`}
                value={row.connector}
                onChange={(connector: string) => onChange({ connector })}
                options={DC_CONNECTOR_TYPES.map((c) => ({ value: c, label: connectorShort(c) }))}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * "Add charger": a charger that connects over OCPP, with its connectors. A
 * connector is either a charger already set up here by hand (it keeps its
 * number and history) or a new one. On success the panel shows the connection
 * settings, the only time the password is given. Mounted only while open.
 */
export function AddChargerPanel({
  stationId,
  points,
  defaultName,
  onClose,
  onCreated,
}: {
  stationId: string;
  /** The station's live rows: their numbers are taken, and its chargers set up by hand can be linked. */
  points: Point[];
  defaultName: string;
  onClose: () => void;
  onCreated: (charger: ChargePoint) => void;
}) {
  const [draft, setDraft] = useState<ChargerDraft>(() => ({ name: defaultName, identity: '', connectors: firstConnectors(points) }));
  const [problems, setProblems] = useState<ChargerProblems>({ connectors: [] });
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ charger: ChargePoint; connection: Connection } | null>(null);
  const taken = points.map((p) => p.pump_number);
  const spare = linkable(points);
  const count = draft.connectors.length;

  const setRows = (map: (rows: ConnectorDraft[]) => ConnectorDraft[]) => {
    setDraft((d) => ({ ...d, connectors: map(d.connectors) }));
  };
  const change = (key: number, patch: Partial<ConnectorDraft>) =>
    setRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const mode = (key: number, next: ConnectorDraft['mode']) =>
    setRows((rows) =>
      rows.map((r) =>
        r.key !== key ? r : { ...r, mode: next, number: next === 'new' && !r.number ? freeNumber(taken, rows, key) : r.number },
      ),
    );
  const add = () => {
    setRows((rows) => [...rows, newConnector(Math.max(-1, ...rows.map((r) => r.key)) + 1, freeNumber(taken, rows))]);
    setProblems({ connectors: [] });
  };
  const remove = (key: number) => {
    setRows((rows) => rows.filter((r) => r.key !== key));
    setProblems({ connectors: [] });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const checked = checkCharger(stationId, draft, taken);
    setProblems(checked.problems);
    if (!checked.body) return;
    setFailure('');
    setSaving(true);
    try {
      const r = await addChargePoint(checked.body);
      setCreated({ charger: r.charge_point, connection: r.connection });
      onCreated(r.charge_point);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'The charger could not be added.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      size={520}
      title={created ? `${created.charger.name} added` : 'Connect a charger'}
      description={
        created
          ? 'Put these settings into the charger so it can connect to Relai.'
          : 'A charger that connects to Relai over OCPP 1.6J, so its status and messages show here live.'
      }
      footer={
        created ? (
          <div className="flex justify-end py-1">
            <Button kind="primary" icon={Check} onClick={onClose}>
              Done
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2.5 py-1">
            <Button kind="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button kind="primary" icon={PlugZap} htmlType="submit" form="charger-add" loading={saving}>
              Add charger
            </Button>
          </div>
        )
      }
    >
      {created ? (
        <ConnectionSettings connection={created.connection} />
      ) : (
        <form id="charger-add" onSubmit={submit} noValidate className="flex flex-col gap-5.5">
          {failure ? <Banner tone="danger" title={failure} /> : null}
          {problems.form ? <Banner tone="danger" title={problems.form} /> : null}
          <TextField
            label="Name"
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            error={problems.name}
            hint="What it is called on this page, such as Charger 1."
            maxLength={NAME_MAX}
            autoComplete="off"
          />
          <TextField
            label="Charge point ID"
            value={draft.identity}
            onChange={(e) => setDraft((d) => ({ ...d, identity: e.target.value }))}
            error={problems.identity}
            hint="The ID the charger signs in with, as set in its OCPP settings, such as KGL-01. 3 to 48 letters, numbers, dots, dashes or underscores, with no spaces."
            maxLength={48}
            mono
            autoComplete="off"
            spellCheck={false}
          />
          <section aria-labelledby="charger-add-connectors" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="charger-add-connectors" className="m-0 text-15 font-semibold text-text">
                Connectors
              </h3>
              <span className="text-12 text-text-muted">{`${count} of ${MAX_CONNECTORS}`}</span>
            </div>
            <p className="m-0 text-12 text-text-muted">
              In the order the charger numbers them: the first here is its connector 1.
            </p>
            {draft.connectors.map((row, i) => (
              <ConnectorRow
                key={row.key}
                index={i}
                row={row}
                rows={draft.connectors}
                spare={spare}
                problems={problems.connectors[i] ?? {}}
                canRemove={count > 1}
                onMode={(m) => mode(row.key, m)}
                onChange={(patch) => change(row.key, patch)}
                onRemove={() => remove(row.key)}
              />
            ))}
            <Button icon={Plus} onClick={add} disabled={count >= MAX_CONNECTORS} className="self-start">
              Add another connector
            </Button>
          </section>
        </form>
      )}
    </SidePanel>
  );
}

/* ---------------------------------------------------------- Charger detail */

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="type-overline text-11 font-medium text-text-muted">{label}</dt>
      <dd className="m-0 text-14 break-words text-text">{children}</dd>
    </div>
  );
}

const notYet = (v: string | null) => v ?? <span className="text-text-muted">Not reported yet</span>;
const at = (iso: string | null, empty = 'Not yet') => (iso ? kigaliExact(iso) : <span className="text-text-muted">{empty}</span>);

/** An inline "are you sure", in the panel where the action was asked for. */
function Confirm({
  title,
  children,
  confirmLabel,
  icon,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  icon: LucideIcon;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-3 rounded-control border border-border bg-surface-muted p-4">
      <p id={id} className="m-0 text-14 font-semibold text-text">
        {title}
      </p>
      <p className="m-0 text-13 leading-[1.5] text-text-secondary">{children}</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="danger" icon={icon} onClick={onConfirm} loading={busy}>
          {confirmLabel}
        </Button>
        <Button kind="ghost" onClick={onCancel} autoFocus>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function MessageRow({ m, now }: { m: OcppMessage; now: number }) {
  const incoming = m.direction === 'in';
  const Arrow = incoming ? ArrowDownLeft : ArrowUpRight;
  return (
    <li className="flex flex-col gap-1.5 border-b border-border py-2.5 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <time dateTime={m.at} title={`${kigaliExact(m.at)}, Kigali time`} className="font-mono text-12 text-text-muted">
          {logTime(m.at, now)}
        </time>
        <span className="inline-flex w-12 items-center gap-1 text-12 font-medium text-text-secondary">
          <Arrow size={14} aria-hidden className="shrink-0" />
          {incoming ? 'In' : 'Out'}
        </span>
        <span className="text-13 font-medium text-text">{m.action ?? 'Reply'}</span>
        <span
          className={cx(
            'rounded-badge px-1.5 py-0.5 font-mono text-11',
            m.message_type === 4 ? 'bg-danger-tint text-danger' : 'bg-surface-muted text-text-secondary',
          )}
        >
          {MESSAGE_TYPE[m.message_type] ?? m.message_type}
        </span>
      </div>
      <details>
        <summary className={cx('w-fit cursor-pointer rounded-badge text-12 font-medium text-link', focusRing)}>
          Show data<span className="sr-only">{` of ${m.action ?? 'the reply'}, ${logTime(m.at, now)}`}</span>
        </summary>
        <pre className="m-0 mt-1.5 max-h-80 overflow-auto rounded-control bg-surface-muted p-3 font-mono text-12 whitespace-pre-wrap break-all text-text">
          {payloadText(m.payload)}
        </pre>
      </details>
    </li>
  );
}

/** The last 100 messages between the charger and Relai, newest first, refreshed every 5 seconds while open. */
function MessageLog({ chargerId, now }: { chargerId: string; now: number }) {
  const log = usePolled(chargerId, () => getMessages(chargerId, 100), 5_000);
  return (
    <section aria-labelledby="charger-log" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id="charger-log" className="m-0 text-15 font-semibold text-text">
          Message log
        </h3>
        <span className="text-12 text-text-muted">Latest 100 · Kigali time · refreshes every 5 seconds</span>
      </div>
      <p className="m-0 text-12 text-text-muted">In: from the charger. Out: from Relai to the charger.</p>
      {log.error && !log.data ? (
        <PanelError message="The message log could not be loaded." onRetry={log.reload} />
      ) : !log.data ? (
        <PanelSkeleton rows={4} />
      ) : log.data.length === 0 ? (
        <p className="m-0 text-14 text-text-secondary">No messages yet. They show here once the charger connects.</p>
      ) : (
        <ol aria-label="Messages, newest first" className="m-0 flex list-none flex-col p-0">
          {log.data.map((m) => (
            <MessageRow key={m.id} m={m} now={now} />
          ))}
        </ol>
      )}
    </section>
  );
}

function ConfigTable({ keys, unknown }: { keys: ConfigurationKey[]; unknown: string[] }) {
  const th = 'border-b border-border py-2 pr-3 text-left type-overline text-11 font-medium text-text-muted last:pr-0';
  const td = 'border-b border-border py-2 pr-3 align-top text-13 text-text last:pr-0';
  return (
    <div className="flex flex-col gap-2">
      {keys.length ? (
        <div className="max-h-96 overflow-auto">
          <table className="w-full border-collapse">
            <caption className="sr-only">Configuration the charger reported</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Setting
                </th>
                <th scope="col" className={th}>
                  Value
                </th>
                <th scope="col" className={th}>
                  Can change
                </th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.key}>
                  <th scope="row" className={cx(td, 'font-mono font-medium break-all')}>
                    {k.key}
                  </th>
                  <td className={cx(td, 'font-mono break-all')}>{k.value ?? <span className="text-text-muted">Not set</span>}</td>
                  <td className={td}>{k.readonly ? 'No' : 'Yes'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {unknown.length ? (
        <p className="m-0 text-12 text-text-muted">{`Not known to this charger: ${unknown.join(', ')}.`}</p>
      ) : null}
    </div>
  );
}

type Outcome = {
  tone: 'success' | 'warning' | 'danger';
  title: string;
  detail: string | null;
  config: { keys: ConfigurationKey[]; unknown: string[] } | null;
};

const AFTER: Partial<Record<ChargerCommand, string>> = {
  'reset-soft': 'It goes offline while it restarts, usually for a minute or two.',
  'reset-hard': 'It goes offline while it restarts, usually for a minute or two.',
  'trigger-meter-values': 'The reading shows in the message log below as MeterValues.',
};

const AFTER_CHARGING: Record<ChargingAction, string> = {
  start: 'The charge shows on the connector once the charger starts it.',
  stop: 'The charge then waits for payment in the app.',
};

/**
 * One charger in full: what it reported about itself, its connectors, its
 * latest charging sessions, the message log, and, for managers and company
 * admins, commands, settings, and closing a charge without payment.
 * `charger` comes from the page's 5 second poll, so it stays current.
 */
export function ChargerPanel({
  charger,
  rows,
  now,
  canManage,
  onClose,
  onChanged,
  onRetired,
}: {
  charger: ChargePoint;
  /** Its connectors' live rows, by pump id, for maintenance. */
  rows: Map<string, Point>;
  now: number;
  canManage: boolean;
  onClose: () => void;
  /** Reload the page's lists. */
  onChanged: () => void;
  onRetired: (charger: ChargePoint) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [confirm, setConfirm] = useState<'reset-hard' | 'password' | 'retire' | null>(null);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [manageError, setManageError] = useState<string | null>(null);
  const [name, setName] = useState(charger.name);
  const [nameError, setNameError] = useState<string | undefined>();
  const [nameSaved, setNameSaved] = useState(false);
  const connectionRef = useRef<HTMLDivElement>(null);

  const active = charger.status === 'active';
  const online = active && charger.connected;
  const connectors = [...charger.connectors].sort((a, b) => a.connector_id - b.connector_id);
  const whole = charger.ocpp_status ? statusOf(charger.ocpp_status, charger.ocpp_error_code) : null;
  /** Start or Stop charging on a connector, if either. */
  const actionOf = (c: ChargePoint['connectors'][number]) => chargingActionOf(c, online, Boolean(rows.get(c.pump_id)?.maintenance));

  useEffect(() => {
    if (connection) connectionRef.current?.focus();
  }, [connection]);

  const run = async (command: ChargerCommand, connector?: number) => {
    setBusy(`${command}:${connector ?? ''}`);
    setOutcome(null);
    setConfirm(null);
    try {
      const r = await sendCommand(charger.id, command, connector);
      if (command === 'get-configuration') {
        const config = configurationOf(r.reply);
        setOutcome({
          tone: 'success',
          title: `Get configuration: ${config.keys.length} ${config.keys.length === 1 ? 'setting' : 'settings'}`,
          detail: null,
          config,
        });
      } else {
        const out = replyOutcome(command, connector, r.reply);
        setOutcome({ tone: out.ok ? 'success' : 'warning', title: out.title, detail: out.ok ? (AFTER[command] ?? null) : null, config: null });
      }
    } catch (err) {
      const f = commandFailure(err instanceof Error ? err.message : '');
      setOutcome({ tone: 'danger', title: f.title, detail: f.detail, config: null });
    } finally {
      setBusy(null);
    }
  };

  /** Start or stop a charge on a connector, then reload the page's lists so the charge shows or ends. */
  const charge = async (action: ChargingAction, pumpId: string, connector: number) => {
    setBusy(`${action}:${connector}`);
    setOutcome(null);
    setConfirm(null);
    try {
      const r = await sendCharging(pumpId, action);
      const out = chargingOutcome(action, connector, r.reply);
      setOutcome({ tone: out.ok ? 'success' : 'warning', title: out.title, detail: out.ok ? AFTER_CHARGING[action] : null, config: null });
    } catch (err) {
      const f = commandFailure(err instanceof Error ? err.message : '');
      setOutcome({ tone: 'danger', title: f.title, detail: f.detail, config: null });
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  const openAuth = async (allow: boolean) => {
    setManageError(null);
    setBusy('auth');
    try {
      await setAllowNoPassword(charger.id, allow);
      onChanged();
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'The setting could not be saved.');
    } finally {
      setBusy(null);
    }
  };

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    const v = name.trim();
    setNameSaved(false);
    if (!v) return setNameError('Give the charger a name.');
    if (v.length > NAME_MAX) return setNameError(`Keep the name to ${NAME_MAX} characters.`);
    setNameError(undefined);
    if (v === charger.name) return;
    setBusy('rename');
    try {
      await renameChargePoint(charger.id, v);
      setNameSaved(true);
      onChanged();
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'The name could not be saved.');
    } finally {
      setBusy(null);
    }
  };

  const newPassword = async () => {
    setBusy('password');
    setManageError(null);
    try {
      setConnection(await rotatePassword(charger.id));
      setConfirm(null);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'A new password could not be made.');
    } finally {
      setBusy(null);
    }
  };

  const retire = async () => {
    setBusy('retire');
    setManageError(null);
    try {
      const r = await retireChargePoint(charger.id);
      onRetired(r ?? charger);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'The charger could not be retired.');
      setBusy(null);
    }
  };

  const cmd = (command: ChargerCommand, icon: LucideIcon, connector?: number, onClick?: () => void) => {
    const key = `${command}:${connector ?? ''}`;
    return (
      <Button
        icon={icon}
        loading={busy === key}
        disabled={busy !== null && busy !== key}
        onClick={onClick ?? (() => run(command, connector))}
      >
        {commandLabel(command, connector)}
      </Button>
    );
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      size={720}
      title={charger.name}
      description={`Charge point ID ${charger.ocpp_identity}`}
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <OnlineDot charger={charger} />
          <span className="text-13 text-text-muted">
            {'Last seen '}
            <Ago iso={charger.last_seen_at} now={now} never="never" />
          </span>
          {online && whole ? (
            <StatusChip tone={whole.tone} icon={whole.icon}>
              {`Whole charger: ${whole.label}`}
            </StatusChip>
          ) : null}
        </div>
        {!active ? <Banner tone="info" title="This charger is retired. It can no longer connect." /> : null}

        <dl className="m-0 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Fact label="Vendor">{notYet(charger.vendor)}</Fact>
          <Fact label="Model">{notYet(charger.model)}</Fact>
          <Fact label="Serial number">{notYet(charger.serial_number)}</Fact>
          <Fact label="Firmware">{notYet(charger.firmware_version)}</Fact>
          <Fact label="Last boot">{at(charger.last_boot_at, 'Not reported yet')}</Fact>
          <Fact label="Configured">{charger.configured_at ? `Yes, ${kigaliExact(charger.configured_at)}` : 'Not yet'}</Fact>
          {charger.connected ? (
            <Fact label="Connected since">{at(charger.connected_at, 'Unknown')}</Fact>
          ) : (
            <Fact label="Disconnected since">{at(charger.disconnected_at, 'Never connected')}</Fact>
          )}
        </dl>

        <section aria-labelledby="charger-connectors" className="flex flex-col gap-2">
          <h3 id="charger-connectors" className="m-0 text-15 font-semibold text-text">
            Connectors
          </h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {connectors.map((c) => {
              const s = connectorLook(c, online, Boolean(rows.get(c.pump_id)?.maintenance));
              return (
                <li
                  key={c.connector_id}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border py-2.5 last:border-b-0"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-14 font-medium text-text">{connectorLine(c)}</span>
                    <span className="text-12 text-text-muted">
                      {[`Number ${c.pump_number}`, connectorShort(c.connector_type) || null].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <StatusChip tone={s.tone} icon={s.icon}>
                      {s.label}
                    </StatusChip>
                    {c.ocpp_status_at ? (
                      <span className="text-12 text-text-muted">
                        {'Reported '}
                        <Ago iso={c.ocpp_status_at} now={now} />
                      </span>
                    ) : null}
                  </span>
                  {active && c.session ? (
                    <div className="basis-full">
                      <SessionNow session={c.session} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        <SessionsSection charger={charger} canManage={canManage} />

        {canManage && active ? (
          <section aria-labelledby="charger-commands" className="flex flex-col gap-3">
            <h3 id="charger-commands" className="m-0 text-15 font-semibold text-text">
              Commands
            </h3>
            {!charger.connected ? (
              <p className="m-0 text-13 text-text-secondary">It is offline, so commands cannot reach it until it connects again.</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {cmd('reset-soft', RotateCcw)}
              {cmd('reset-hard', Power, undefined, () => {
                setOutcome(null);
                setConfirm('reset-hard');
              })}
              {cmd('get-configuration', SlidersHorizontal)}
            </div>
            <p className="m-0 text-12 text-text-muted">
              Both restarts end any charge in progress: soft ends it cleanly first, hard restarts at once.
            </p>
            {confirm === 'reset-hard' ? (
              <Confirm
                title={`Restart ${charger.name} now?`}
                confirmLabel="Restart now"
                icon={Power}
                busy={busy === 'reset-hard:'}
                onConfirm={() => run('reset-hard')}
                onCancel={() => setConfirm(null)}
              >
                A hard restart stops any charge in progress at once, and the charger is offline for a minute or two.
              </Confirm>
            ) : null}
            {connectors.length ? (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {connectors.map((c) => {
                  const action = actionOf(c);
                  const key = action ? `${action}:${c.connector_id}` : '';
                  return (
                    <li key={c.connector_id} className="flex flex-wrap gap-2">
                      {action ? (
                        <Button
                          icon={action === 'start' ? CirclePlay : CircleStop}
                          loading={busy === key}
                          disabled={busy !== null && busy !== key}
                          onClick={() => void charge(action, c.pump_id, c.connector_id)}
                        >
                          {chargingLabel(action, c.connector_id)}
                        </Button>
                      ) : null}
                      {cmd('unlock', LockOpen, c.connector_id)}
                      {cmd('trigger-meter-values', Gauge, c.connector_id)}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {connectors.some((c) => actionOf(c) === 'start') ? (
              <p className="m-0 text-12 text-text-muted">Start charging needs the cable in the car first.</p>
            ) : null}
            <div aria-live="polite" className="flex flex-col gap-3">
              {outcome ? (
                <>
                  <Banner tone={outcome.tone} title={outcome.title}>
                    {outcome.detail}
                  </Banner>
                  {outcome.config ? <ConfigTable keys={outcome.config.keys} unknown={outcome.config.unknown} /> : null}
                </>
              ) : null}
            </div>
          </section>
        ) : null}

        <MessageLog chargerId={charger.id} now={now} />

        {canManage && active ? (
          <section aria-labelledby="charger-settings" className="flex flex-col gap-4 border-t border-border pt-5">
            <h3 id="charger-settings" className="m-0 text-15 font-semibold text-text">
              Settings
            </h3>
            <form onSubmit={rename} noValidate className="flex flex-wrap items-start gap-3">
              <TextField
                label="Name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameSaved(false);
                }}
                error={nameError}
                hint={nameSaved ? 'Name saved.' : undefined}
                maxLength={NAME_MAX}
                autoComplete="off"
                className="min-w-0 flex-1"
              />
              <Button htmlType="submit" icon={Check} loading={busy === 'rename'} className="mt-6.25">
                Save name
              </Button>
            </form>
            <div className="flex flex-col gap-2">
              <Toggle
                label="Allow connecting without a password (testing only)"
                checked={Boolean(charger.allow_no_password)}
                loading={busy === 'auth'}
                disabled={busy !== null && busy !== 'auth'}
                onChange={(on) => void openAuth(on)}
              />
              <p className="m-0 text-13 text-text-secondary">
                For browser simulators such as devtest.run, which cannot send a password. A charger that sends a wrong password is still refused.
              </p>
              {charger.allow_no_password ? (
                <Banner tone="warning" icon={ShieldAlert} title="Anyone who knows this charge point ID can connect as this charger">
                  {`Use it only with a test charger, and turn it off when you are done. Turning it off disconnects a charger that got in without a password.`}
                </Banner>
              ) : null}
            </div>
            {manageError ? <Banner tone="danger" title={manageError} /> : null}
            {connection ? (
              <div ref={connectionRef} tabIndex={-1} className="flex flex-col gap-4 rounded-control border border-border p-4 outline-none">
                <ConnectionSettings connection={connection} />
              </div>
            ) : null}
            {confirm === 'password' ? (
              <Confirm
                title={`Make a new password for ${charger.name}?`}
                confirmLabel="Make new password"
                icon={KeyRound}
                busy={busy === 'password'}
                onConfirm={newPassword}
                onCancel={() => setConfirm(null)}
              >
                The old password stops working at once. The charger stays offline until the new one is in its settings.
              </Confirm>
            ) : null}
            {confirm === 'retire' ? (
              <Confirm
                title={`Retire ${charger.name}?`}
                confirmLabel="Retire charger"
                icon={Trash2}
                busy={busy === 'retire'}
                onConfirm={retire}
                onCancel={() => setConfirm(null)}
              >
                It can no longer connect, and it is hidden from this page. Sales already made on its connectors stay in the
                reports.
              </Confirm>
            ) : null}
            {confirm === null ? (
              <div className="flex flex-wrap gap-2">
                <Button icon={KeyRound} onClick={() => setConfirm('password')} disabled={busy !== null}>
                  New password
                </Button>
                <Button kind="danger" icon={Trash2} onClick={() => setConfirm('retire')} disabled={busy !== null}>
                  Retire charger
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </SidePanel>
  );
}
