import {
  Ban,
  Bookmark,
  CircleCheck,
  CircleDashed,
  CirclePause,
  Hourglass,
  Plug,
  TriangleAlert,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import api from '@/lib/api';
import type { StatusTone } from '@/components/ui';
import type { Point } from '@/components/pumps/data';
import { isEvProductType, productName } from '@/lib/product-types';

/*
 * Chargers that connect to Relai over OCPP 1.6J. One physical charger is one
 * charge point; each of its connectors is a pump row, so sales, readings and
 * reports stay per pump. On screen they are "charger" and "connector".
 */

export type OcppStatus =
  | 'Available'
  | 'Preparing'
  | 'Charging'
  | 'SuspendedEV'
  | 'SuspendedEVSE'
  | 'Finishing'
  | 'Reserved'
  | 'Unavailable'
  | 'Faulted';

export type ChargerProduct = 'EV_DC_FAST' | 'EV_DC_ULTRA';

export interface ChargeConnector {
  connector_id: number;
  pump_id: string;
  pump_number: number;
  product_type: ChargerProduct | string;
  connector_type: string | null;
  power_kw: number | null;
  ocpp_status: OcppStatus | string | null;
  ocpp_error_code: string | null;
  ocpp_status_at: string | null;
  live_status: 'charging' | 'available' | 'offline';
}

/** GET /charge-points, one row. */
export interface ChargePoint {
  id: string;
  station_id: string;
  name: string;
  /** The charge point ID the charger sends when it connects. */
  ocpp_identity: string;
  status: 'active' | 'retired';
  /** Testing only: the charger may connect without a password (browser simulators cannot send one). */
  allow_no_password?: boolean;
  vendor: string | null;
  model: string | null;
  serial_number: string | null;
  firmware_version: string | null;
  connected: boolean;
  connected_at: string | null;
  disconnected_at: string | null;
  last_seen_at: string | null;
  last_boot_at: string | null;
  configured_at: string | null;
  /** The whole charger (connector 0). */
  ocpp_status: string | null;
  ocpp_error_code: string | null;
  created_at: string;
  connectors: ChargeConnector[];
}

/** Where and how the charger signs in. The password is shown once and never returned again. */
export interface Connection {
  url: string;
  charge_point_id: string;
  password: string;
}

export interface OcppMessage {
  id: string;
  direction: 'in' | 'out';
  /** 2 a call, 3 its result, 4 an error. */
  message_type: 2 | 3 | 4;
  action: string | null;
  unique_id: string;
  payload: unknown;
  at: string;
}

export type NewConnector =
  | { pump_id: string }
  | { pump_number: number; product_type: ChargerProduct; connector_type: string; power_kw: number };

export interface NewChargePoint {
  station_id: string;
  name: string;
  ocpp_identity: string;
  connectors: NewConnector[];
}

export type ChargerCommand = 'reset-soft' | 'reset-hard' | 'unlock' | 'trigger-meter-values' | 'get-configuration';

export interface CommandResult {
  command: string;
  reply: unknown;
}

export interface ConfigurationKey {
  key: string;
  value?: string | null;
  readonly: boolean;
}

/* ------------------------------------------------------------------ API */

/** Polled every 5 seconds, so these skip the 15 second GET cache (see src/lib/api.ts). */
const FRESH = { headers: { 'x-no-cache': '1' } };

export const getChargePoints = (stationId: string) =>
  api.get('/charge-points', { params: { station_id: stationId }, ...FRESH }).then((r) => r.data as ChargePoint[]);

export const addChargePoint = (body: NewChargePoint) =>
  api.post('/charge-points', body).then((r) => r.data as { charge_point: ChargePoint; connection: Connection });

export const rotatePassword = (id: string) =>
  api.post(`/charge-points/${id}/rotate-password`).then((r) => (r.data as { connection: Connection }).connection);

export const getMessages = (id: string, limit = 100) =>
  api.get(`/charge-points/${id}/messages`, { params: { limit }, ...FRESH }).then((r) => r.data as OcppMessage[]);

export const sendCommand = (id: string, command: ChargerCommand, connector?: number) =>
  api
    .post(`/charge-points/${id}/commands/${command}${connector === undefined ? '' : `/${connector}`}`)
    .then((r) => r.data as CommandResult);

export const renameChargePoint = (id: string, name: string) =>
  api.patch(`/charge-points/${id}`, { name }).then((r) => r.data as ChargePoint);

/** Testing only: accept the charger when it sends no password, as browser simulators cannot send one. */
export const setAllowNoPassword = (id: string, allow: boolean) =>
  api.patch(`/charge-points/${id}`, { allow_no_password: allow }).then((r) => r.data as ChargePoint);

export const retireChargePoint = (id: string) => api.delete(`/charge-points/${id}`).then((r) => r.data as ChargePoint);

/* -------------------------------------------------------------- Status words */

export interface StatusLook {
  label: string;
  tone: StatusTone;
  icon: LucideIcon;
}

const OCPP: Record<OcppStatus, StatusLook> = {
  Available: { label: 'Available', tone: 'success', icon: CircleCheck },
  Preparing: { label: 'Preparing', tone: 'info', icon: Plug },
  Charging: { label: 'Charging', tone: 'info', icon: Zap },
  SuspendedEV: { label: 'Paused by the car', tone: 'warning', icon: CirclePause },
  SuspendedEVSE: { label: 'Paused by the charger', tone: 'warning', icon: CirclePause },
  Finishing: { label: 'Finishing', tone: 'info', icon: Hourglass },
  Reserved: { label: 'Reserved', tone: 'neutral', icon: Bookmark },
  Unavailable: { label: 'Unavailable', tone: 'neutral', icon: Ban },
  Faulted: { label: 'Fault', tone: 'danger', icon: TriangleAlert },
};

export const OFFLINE: StatusLook = { label: 'Offline', tone: 'neutral', icon: CircleDashed };
export const OUT_OF_SERVICE: StatusLook = { label: 'Out of service', tone: 'warning', icon: Wrench };

/**
 * What a connector (or the whole charger) reported, in plain words: "Paused by
 * the car" for SuspendedEV, "Fault · GroundFailure" for a fault with its code.
 */
export function statusOf(status: string | null | undefined, errorCode?: string | null): StatusLook {
  if (!status) return { label: 'No status yet', tone: 'neutral', icon: CircleDashed };
  const known = OCPP[status as OcppStatus];
  if (!known) return { label: status, tone: 'neutral', icon: CircleDashed };
  if (status === 'Faulted' && errorCode && errorCode !== 'NoError') return { ...known, label: `Fault · ${errorCode}` };
  return known;
}

/**
 * A connector's chip: Out of service while it is in maintenance, Offline while
 * its charger is not connected (what it said last may no longer be true), and
 * otherwise what the charger reports.
 */
export function connectorLook(c: Pick<ChargeConnector, 'ocpp_status' | 'ocpp_error_code'>, connected: boolean, inMaintenance = false): StatusLook {
  if (inMaintenance) return OUT_OF_SERVICE;
  if (!connected) return OFFLINE;
  return statusOf(c.ocpp_status, c.ocpp_error_code);
}

/** The charger's own state, as a word beside a dot. */
export function onlineOf(cp: Pick<ChargePoint, 'status' | 'connected'>): { word: 'Online' | 'Offline' | 'Retired'; dot: string } {
  if (cp.status === 'retired') return { word: 'Retired', dot: 'bg-text-muted' };
  return cp.connected ? { word: 'Online', dot: 'bg-success' } : { word: 'Offline', dot: 'bg-danger' };
}

/** "DC fast", "DC ultra". */
export const chargerProductName = (type: string) => productName(type).replace(/^EV · /, '');

/** "Connector 1 · DC fast · 120 kW". */
export function connectorLine(c: Pick<ChargeConnector, 'connector_id' | 'product_type' | 'power_kw'>): string {
  return [
    `Connector ${c.connector_id}`,
    chargerProductName(c.product_type),
    c.power_kw ? `${c.power_kw.toLocaleString('en-US')} kW` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/* ------------------------------------------------------------------- Times */

/** "just now", "2 min ago", "3 hours ago", "4 days ago". */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.floor((now - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
}

/** "30 Nov 2026, 10:42:05": the exact time in Kigali, for a tooltip or a detail. */
export const kigaliExact = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Africa/Kigali',
  }).format(new Date(iso));

const kigaliDay = (at: number) => new Date(at + 2 * 3600_000).toISOString().slice(0, 10);

/** A message's time in Kigali: "10:42:05" today, "29 Nov, 10:42:05" before. */
export function logTime(iso: string, now = Date.now()): string {
  const at = Date.parse(iso);
  const opts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Africa/Kigali',
  };
  if (kigaliDay(at) !== kigaliDay(now)) Object.assign(opts, { day: 'numeric', month: 'short' });
  return new Intl.DateTimeFormat('en-GB', opts).format(new Date(at));
}

/* ------------------------------------------------------------- The message log */

export const MESSAGE_TYPE: Record<OcppMessage['message_type'], string> = { 2: 'Call', 3: 'Result', 4: 'Error' };

/** The payload as an indented block of JSON. */
export function payloadText(payload: unknown): string {
  if (payload === undefined) return '';
  try {
    return JSON.stringify(payload, null, 2) ?? String(payload);
  } catch {
    return String(payload);
  }
}

/* ---------------------------------------------------------------- Commands */

/** What a command button says: "Restart (soft)", "Unlock connector 2". */
export function commandLabel(command: ChargerCommand, connector?: number): string {
  switch (command) {
    case 'reset-soft':
      return 'Restart (soft)';
    case 'reset-hard':
      return 'Restart (hard)';
    case 'unlock':
      return `Unlock connector ${connector}`;
    case 'trigger-meter-values':
      return `Read meter on connector ${connector}`;
    case 'get-configuration':
      return 'Get configuration';
  }
}

const REPLY_WORDS: Record<string, { ok: boolean; words: string }> = {
  Accepted: { ok: true, words: 'accepted' },
  Rejected: { ok: false, words: 'refused' },
  Unlocked: { ok: true, words: 'unlocked' },
  UnlockFailed: { ok: false, words: 'could not unlock' },
  NotSupported: { ok: false, words: 'not supported by this charger' },
  NotImplemented: { ok: false, words: 'not supported by this charger' },
};

/** The charger's answer in words: "Restart (soft): accepted". */
export function replyOutcome(command: ChargerCommand, connector: number | undefined, reply: unknown): { ok: boolean; title: string } {
  const label = commandLabel(command, connector);
  const status = reply && typeof reply === 'object' ? (reply as { status?: unknown }).status : undefined;
  if (typeof status === 'string') {
    const known = REPLY_WORDS[status] ?? { ok: false, words: status };
    return { ok: known.ok, title: `${label}: ${known.words}` };
  }
  return { ok: true, title: `${label}: answered` };
}

/** The settings a get-configuration reply carries, and the names the charger did not know. */
export function configurationOf(reply: unknown): { keys: ConfigurationKey[]; unknown: string[] } {
  const r = (reply && typeof reply === 'object' ? reply : {}) as { configurationKey?: unknown; unknownKey?: unknown };
  const keys = Array.isArray(r.configurationKey)
    ? (r.configurationKey as ConfigurationKey[]).filter((k) => k && typeof k.key === 'string')
    : [];
  const unknown = Array.isArray(r.unknownKey) ? (r.unknownKey as unknown[]).map(String) : [];
  return { keys, unknown };
}

/** Plain words for a command that did not reach the charger. */
export function commandFailure(message: string): { title: string; detail: string | null } {
  if (/offline|not connected/i.test(message)) {
    return { title: 'Charger offline', detail: 'Commands reach it only while it is connected. Check its power and internet connection.' };
  }
  if (/did not answer|timed? ?out/i.test(message)) {
    return { title: 'The charger did not answer', detail: 'It may be busy or have a weak connection. Try again in a minute.' };
  }
  return { title: message || 'The command could not be sent.', detail: null };
}

/* ------------------------------------------------------- Grouping the page */

export interface ChargerGroup {
  charger: ChargePoint;
  /** The live rows of its connectors, by pump id. */
  rows: Map<string, Point>;
}

/**
 * Splits the live rows: a connector of an active OCPP charger goes inside its
 * charger's card; everything else (pumps, chargers set up by hand, connectors
 * of a retired or unknown charger) keeps its own card.
 */
export function groupConnectors(points: Point[], chargers: ChargePoint[]): { points: Point[]; chargers: ChargerGroup[] } {
  const groups = chargers.map((charger) => ({ charger, rows: new Map<string, Point>() }));
  const active = new Map(groups.filter((g) => g.charger.status === 'active').map((g) => [g.charger.id, g]));
  const loose: Point[] = [];
  for (const p of points) {
    const g = p.charge_point_id ? active.get(p.charge_point_id) : undefined;
    if (g) g.rows.set(p.id, p);
    else loose.push(p);
  }
  return { points: loose, chargers: groups };
}

/** Charger names in counting order: "Charger 2" before "Charger 10". */
export const byName = (a: ChargePoint, b: ChargePoint) => a.name.localeCompare(b.name, 'en', { numeric: true });

/* ------------------------------------------------------- Adding a charger */

export const IDENTITY_RE = /^[A-Za-z0-9._-]{3,48}$/;
export const NAME_MAX = 60;
export const MAX_CONNECTORS = 8;
/** DC connectors only, as the API names them: Type 2 is AC. CCS is shown as CCS2. */
export const DC_CONNECTOR_TYPES = ['CCS', 'CHADEMO', 'GBT', 'TESLA'] as const;
export const DEFAULT_CONNECTOR_TYPE = 'CCS';

/** Null when the charge point ID is usable; otherwise what to change. */
export function checkIdentity(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Enter the charge point ID set in the charger.';
  if (IDENTITY_RE.test(v)) return null;
  return 'Use 3 to 48 letters, numbers, dots, dashes or underscores, with no spaces.';
}

export interface ConnectorDraft {
  /** Stable across adding and removing rows, for React keys and field ids. */
  key: number;
  mode: 'existing' | 'new';
  pumpId: string | null;
  number: number | null;
  product: ChargerProduct;
  connector: string;
  power: number | null;
}

export interface ChargerDraft {
  name: string;
  identity: string;
  connectors: ConnectorDraft[];
}

export interface ConnectorProblems {
  pump?: string;
  number?: string;
  power?: string;
}

export interface ChargerProblems {
  name?: string;
  identity?: string;
  connectors: ConnectorProblems[];
  form?: string;
}

/** Chargers at the station that can become a connector: set up by hand and not on a charger yet. */
export const linkable = (points: Point[]) => points.filter((p) => isEvProductType(p.product_type) && !p.charge_point_id);

/** The next number after every one in use at the station and in the form. */
export function freeNumber(taken: number[], rows: ConnectorDraft[], exceptKey?: number): number {
  const used = [
    ...taken,
    ...rows.filter((r) => r.mode === 'new' && r.key !== exceptKey && r.number).map((r) => r.number as number),
  ];
  return used.length ? Math.max(...used) + 1 : 1;
}

export function newConnector(key: number, number: number | null, mode: ConnectorDraft['mode'] = 'new'): ConnectorDraft {
  return { key, mode, pumpId: null, number, product: 'EV_DC_FAST', connector: DEFAULT_CONNECTOR_TYPE, power: null };
}

/**
 * The form's first rows: two connectors, as a twin-gun charger has. A row is
 * one of the chargers already set up here while there are some to choose
 * from, and otherwise a new connector with the next free number.
 */
export function firstConnectors(points: Point[], count = 2): ConnectorDraft[] {
  const taken = points.map((p) => p.pump_number);
  const spare = linkable(points).length;
  const rows: ConnectorDraft[] = [];
  for (let i = 0; i < count; i += 1) {
    rows.push(i < spare ? newConnector(i, null, 'existing') : newConnector(i, freeNumber(taken, rows)));
  }
  return rows;
}

/** Checks the form and builds the request body, connector 1 first. */
export function checkCharger(
  stationId: string,
  draft: ChargerDraft,
  taken: number[],
): { body: NewChargePoint | null; problems: ChargerProblems } {
  const problems: ChargerProblems = { connectors: draft.connectors.map(() => ({})) };
  const name = draft.name.trim();
  if (!name) problems.name = 'Give the charger a name, such as Charger 1.';
  else if (name.length > NAME_MAX) problems.name = `Keep the name to ${NAME_MAX} characters.`;
  const identity = checkIdentity(draft.identity);
  if (identity) problems.identity = identity;
  if (draft.connectors.length < 1 || draft.connectors.length > MAX_CONNECTORS) {
    problems.form = `A charger has 1 to ${MAX_CONNECTORS} connectors.`;
  }

  const numbers = draft.connectors.filter((c) => c.mode === 'new').map((c) => c.number);
  draft.connectors.forEach((c, i) => {
    const p = problems.connectors[i];
    if (c.mode === 'existing') {
      if (!c.pumpId) p.pump = 'Choose which charger this connector is.';
      else if (draft.connectors.some((o, j) => j !== i && o.mode === 'existing' && o.pumpId === c.pumpId)) {
        p.pump = 'Each connector is a different charger.';
      }
      return;
    }
    if (!c.number || c.number < 1 || !Number.isInteger(c.number)) p.number = 'Give it a whole number of 1 or more.';
    else if (taken.includes(c.number)) p.number = `Number ${c.number} is already used at this station.`;
    else if (numbers.filter((n) => n === c.number).length > 1) p.number = `Number ${c.number} is used twice in this form.`;
    if (!(c.power && c.power > 0)) p.power = 'Give the connector’s rated power in kW.';
    else if (c.power > 1000) p.power = 'Give a power of 1000 kW or less.';
  });

  const ok =
    !problems.name &&
    !problems.identity &&
    !problems.form &&
    problems.connectors.every((p) => !p.pump && !p.number && !p.power);
  if (!ok) return { body: null, problems };
  return {
    problems,
    body: {
      station_id: stationId,
      name,
      ocpp_identity: draft.identity.trim(),
      connectors: draft.connectors.map((c) =>
        c.mode === 'existing'
          ? { pump_id: c.pumpId as string }
          : {
              pump_number: c.number as number,
              product_type: c.product,
              connector_type: c.connector,
              power_kw: c.power as number,
            },
      ),
    },
  };
}
