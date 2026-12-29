import {
  Ban,
  Bookmark,
  CircleCheck,
  CircleDashed,
  CirclePause,
  CircleX,
  HandCoins,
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
import { PAY } from '@/components/transactions/pay';
import { ymd } from '@/lib/kigali';
import { transactionsHref } from '@/lib/links';
import { isEvProductType, isSellableProduct, productName } from '@/lib/product-types';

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

/** EV charging; DC ultra is retired and only on old connectors. */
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
  /**
   * The connector's open session: charging, or finished and waiting for the
   * attendant to take payment. A connector can be Available and still have one.
   * Absent on answers from before charging sessions.
   */
  session?: ChargingSession | null;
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
  /** Where it is; absent on answers from before the platform list. */
  company_id?: string | null;
  company_name?: string | null;
  station_name?: string | null;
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

/**
 * A connector to create: a charger already set up here by hand (`pump_id`), or a
 * new one. The API fills in what a new one leaves out: CCS, 120 kW, the next free
 * number at the station, and EV charging.
 */
export type NewConnector =
  | { pump_id: string }
  | { connector_type?: string; power_kw?: number; pump_number?: number; product_type?: 'EV_DC_FAST' };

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

/** Every charger of every company, by company, station and name: the platform admin only. */
export const getAllChargePoints = () => api.get('/charge-points', FRESH).then((r) => r.data as ChargePoint[]);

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

/**
 * "DC ultra" or "AC": what an old charger or connector sells when that is retired.
 * Null for EV charging, which every charger sells now, so it goes without saying.
 */
export function retiredProductName(type: string): string | null {
  return isSellableProduct(type) ? null : productName(type).replace(/^EV · /, '');
}

/** "Connector 1 · 120 kW", or "Connector 2 · DC ultra · 120 kW" on an old connector. */
export function connectorLine(c: Pick<ChargeConnector, 'connector_id' | 'product_type' | 'power_kw'>): string {
  return [
    `Connector ${c.connector_id}`,
    retiredProductName(c.product_type),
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

function outcomeOf(label: string, reply: unknown): { ok: boolean; title: string } {
  const status = reply && typeof reply === 'object' ? (reply as { status?: unknown }).status : undefined;
  if (typeof status === 'string') {
    const known = REPLY_WORDS[status] ?? { ok: false, words: status };
    return { ok: known.ok, title: `${label}: ${known.words}` };
  }
  return { ok: true, title: `${label}: answered` };
}

/** The charger's answer in words: "Restart (soft): accepted". */
export const replyOutcome = (command: ChargerCommand, connector: number | undefined, reply: unknown) =>
  outcomeOf(commandLabel(command, connector), reply);

/* ------------------------------------------------- Start and stop a charge */

/*
 * A station manager or company admin can start a charge on a connector (the
 * cable must be in the car) or stop the one on it. The charger then reports
 * the charge as usual, so it shows on the page like any other.
 */

export type ChargingAction = 'start' | 'stop';

/** POST /pumps/:id/charging/start or /stop, on the connector's pump. */
export const sendCharging = (pumpId: string, action: ChargingAction) =>
  api.post(`/pumps/${pumpId}/charging/${action}`).then((r) => r.data as CommandResult);

/** "Start charging on connector 1", "Stop charging on connector 2". */
export const chargingLabel = (action: ChargingAction, connector: number) =>
  `${action === 'start' ? 'Start' : 'Stop'} charging on connector ${connector}`;

const READY_TO_START = new Set<string>(['Available', 'Preparing']);

/**
 * The button a connector offers: Stop while a charge is on it; Start while its
 * charger is online, it is Available or Preparing, nothing charges and it is
 * not out for maintenance; otherwise neither.
 */
export function chargingActionOf(
  c: Pick<ChargeConnector, 'ocpp_status' | 'session'>,
  online: boolean,
  inMaintenance = false,
): ChargingAction | null {
  if (c.session?.status === 'charging') return 'stop';
  if (online && !inMaintenance && c.ocpp_status && READY_TO_START.has(c.ocpp_status)) return 'start';
  return null;
}

/** The charger's answer in words: "Start charging on connector 1: accepted". */
export const chargingOutcome = (action: ChargingAction, connector: number, reply: unknown) =>
  outcomeOf(chargingLabel(action, connector), reply);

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
/**
 * A new connector's defaults, as the API's: the Winline 240 kW (YLNXD240K02) has
 * two CCS2 connectors that charge at 120 kW each at the same time.
 */
export const DEFAULT_CONNECTOR_TYPE = 'CCS';
export const DEFAULT_POWER_KW = 120;
export const DEFAULT_CONNECTOR_COUNT = 2;

/** Null when the charge point ID is usable; otherwise what to change. */
export function checkIdentity(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Enter the charge point ID set in the charger.';
  if (IDENTITY_RE.test(v)) return null;
  return 'Use 3 to 48 letters, numbers, dots, dashes or underscores, with no spaces.';
}

/**
 * One connector in the form. A new one sells EV charging and takes the next free
 * number at the station, so it asks only its connector type and power.
 */
export interface ConnectorDraft {
  /** Stable across adding and removing rows, for React keys and field ids. */
  key: number;
  mode: 'existing' | 'new';
  pumpId: string | null;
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

export function newConnector(key: number, mode: ConnectorDraft['mode'] = 'new'): ConnectorDraft {
  return { key, mode, pumpId: null, connector: DEFAULT_CONNECTOR_TYPE, power: DEFAULT_POWER_KW };
}

/** The form's first rows: two new connectors, CCS2 at 120 kW, as the Winline 240 kW has. */
export function firstConnectors(count = DEFAULT_CONNECTOR_COUNT): ConnectorDraft[] {
  return Array.from({ length: count }, (_, i) => newConnector(i));
}

/** Checks the form and builds the request body, connector 1 first. */
export function checkCharger(stationId: string, draft: ChargerDraft): { body: NewChargePoint | null; problems: ChargerProblems } {
  const problems: ChargerProblems = { connectors: draft.connectors.map(() => ({})) };
  const name = draft.name.trim();
  if (!name) problems.name = 'Give the charger a name, such as Charger 1.';
  else if (name.length > NAME_MAX) problems.name = `Keep the name to ${NAME_MAX} characters.`;
  const identity = checkIdentity(draft.identity);
  if (identity) problems.identity = identity;
  if (draft.connectors.length < 1 || draft.connectors.length > MAX_CONNECTORS) {
    problems.form = `A charger has 1 to ${MAX_CONNECTORS} connectors.`;
  }

  draft.connectors.forEach((c, i) => {
    const p = problems.connectors[i];
    if (c.mode === 'existing') {
      if (!c.pumpId) p.pump = 'Choose which charger this connector is.';
      else if (draft.connectors.some((o, j) => j !== i && o.mode === 'existing' && o.pumpId === c.pumpId)) {
        p.pump = 'Each connector is a different charger.';
      }
      return;
    }
    if (!(c.power && c.power > 0)) p.power = 'Give the connector’s rated power in kW.';
    else if (c.power > 1000) p.power = 'Give a power of 1000 kW or less.';
  });

  const ok =
    !problems.name &&
    !problems.identity &&
    !problems.form &&
    problems.connectors.every((p) => !p.pump && !p.power);
  if (!ok) return { body: null, problems };
  return {
    problems,
    body: {
      station_id: stationId,
      name,
      ocpp_identity: draft.identity.trim(),
      // A new connector sends no number or product: the API gives it the next free
      // number at the station, and it sells EV charging.
      connectors: draft.connectors.map((c) =>
        c.mode === 'existing' ? { pump_id: c.pumpId as string } : { connector_type: c.connector, power_kw: c.power as number },
      ),
    },
  };
}

/* ------------------------------------------------------- Charging sessions */

export type SessionStatus = 'charging' | 'awaiting_payment' | 'paid' | 'unpaid' | 'void';

/**
 * One charge on one connector, as the charger reported it: it starts, sends a
 * meter reading every 10 to 15 seconds, and stops. The price per kWh is fixed
 * when it starts, and kWh and RWF come from the charger's meter, so nobody can
 * change them.
 */
export interface ChargingSession {
  id: string;
  ocpp_transaction_id: number;
  charge_point_id: string;
  /** "Charger 1". */
  charger_name: string;
  connector_id: number;
  pump_id: string;
  pump_number: number;
  station_id: string;
  product_type: ChargerProduct | string;
  /** RWF per kWh, fixed when the charge started. */
  unit_price: number;
  /** The card or tag the charger sent with the charge ("Card No." on its screen). Not shown: charges are started by hand for now. */
  id_tag: string | null;
  /** Started by an attendant from the app rather than at the charger; absent on answers from before it. */
  started_from_app?: boolean;
  /** 2 decimals; while charging, the energy so far from the latest meter reading. */
  kwh: number;
  /** Whole RWF, kWh times the price, rounded; so far while charging. */
  amount: number;
  /** The latest charging power, 1 decimal. */
  power_kw: number | null;
  /** The car's battery level, when the charger reports it. */
  soc_percent: number | null;
  /** The latest voltage (V) and current (A), while it charges and the charger reports them; absent on answers from before them. */
  voltage_v?: number | null;
  current_a?: number | null;
  started_at: string;
  stopped_at: string | null;
  /** As the charger sent it: EVDisconnected, Local, Remote… */
  stop_reason: string | null;
  /** The charger sent the start or stop long after it happened (it was offline, say); the times are the charger's. */
  received_late: boolean;
  status: SessionStatus | string;
  /** The attendant who took the payment in the app; only one can hold a charge. */
  claimed_by: SessionPerson | null;
  /*
   * The fields below come with payment. They are absent on answers from
   * before it, so each is optional.
   */
  /** When the attendant took it. */
  claimed_at?: string | null;
  /** The shift of the attendant who took it. */
  shift_id?: string | null;
  /** The sale, once paid. */
  transaction_id: string | null;
  sale?: SessionSale | null;
  unpaid_reason: string | null;
  /** Why a manager voided it. */
  void_reason?: string | null;
  /** When it became paid, not paid or void. */
  resolved_at?: string | null;
  /** Who marked it paid (the attendant who took it), not paid or void. */
  resolved_by?: SessionPerson | null;
}

/** Someone who took, settled or voided a charge. The name can be missing. */
export interface SessionPerson {
  id: string;
  name: string | null;
}

/** The sale a charge was paid with. */
export interface SessionSale {
  id: string;
  /** CASH, CARD, MOMO, CHEQUE, ACCOUNT, VOUCHER or INVOICE, as on any sale. */
  payment_method: string;
  /** Whole RWF; less than the charge's amount when a card discount applied. */
  total_amount: number;
  timestamp: string;
  /** Its EBM receipt: pending, sending, signed, failed or cancelled; null when it has none. */
  ebm_status: string | null;
}

/** A meter reading during a session. */
export interface SessionSample {
  at: string;
  /** Energy so far in the session. */
  kwh: number | null;
  power_kw: number | null;
  soc_percent: number | null;
  /** Absent on answers from before voltage and current were kept. */
  voltage_v?: number | null;
  current_a?: number | null;
}

/** GET /charging-sessions/:id: the session and its readings, oldest first. */
export type SessionDetail = ChargingSession & { samples: SessionSample[] };

export const SESSION_LIMIT = 50;

/** A charger's latest sessions, every status, newest first. Polled, so past the GET cache. */
export const getSessions = (stationId: string, chargePointId: string, limit = SESSION_LIMIT) =>
  api
    .get('/charging-sessions', {
      params: { station_id: stationId, charge_point_id: chargePointId, status: 'all', limit },
      ...FRESH,
    })
    .then((r) => (r.data as { data?: ChargingSession[] }).data ?? []);

export const getSession = (id: string) => api.get(`/charging-sessions/${id}`, FRESH).then((r) => r.data as SessionDetail);

const SESSION: Record<SessionStatus, StatusLook> = {
  charging: { label: 'Charging', tone: 'info', icon: Zap },
  awaiting_payment: { label: 'Waiting for payment', tone: 'warning', icon: HandCoins },
  paid: { label: 'Paid', tone: 'success', icon: CircleCheck },
  unpaid: { label: 'Not paid', tone: 'danger', icon: CircleX },
  void: { label: 'Cancelled', tone: 'neutral', icon: Ban },
};

/** A session's status in words, with its tone and icon. */
export const sessionStatusOf = (status: string): StatusLook =>
  SESSION[status as SessionStatus] ?? { label: status, tone: 'neutral', icon: CircleDashed };

/** Still on the connector: charging, or finished and waiting for payment. */
export const isOpenSession = (s: Pick<ChargingSession, 'status'> | null | undefined) =>
  s?.status === 'charging' || s?.status === 'awaiting_payment';

const STOP_REASONS: Record<string, string> = {
  EVDisconnected: 'The car was unplugged',
  Local: 'Stopped at the charger',
  Remote: 'Stopped from Relai',
  EmergencyStop: 'The emergency stop was pressed',
  PowerLoss: 'The charger lost power',
  HardReset: 'The charger restarted (hard)',
  SoftReset: 'The charger restarted (soft)',
  Reboot: 'The charger restarted',
  UnlockCommand: 'The connector was unlocked from Relai',
  DeAuthorized: 'The card or tag was refused',
  Other: 'Other reason',
};

/**
 * Why the charger stopped, in plain words. OCPP 1.6 lets a charger leave the
 * reason out only when it was stopped at the charger itself.
 */
export function stopReasonText(reason: string | null | undefined): string {
  if (!reason) return STOP_REASONS.Local;
  return STOP_REASONS[reason] ?? reason;
}

const minutesBetween = (startIso: string, endIso: string | null | undefined, now: number) =>
  Math.max(0, Math.floor(((endIso ? Date.parse(endIso) : now) - Date.parse(startIso)) / 60_000));

/** "0:07", "1:42", "26:05": hours and minutes from the start to the stop, or to now while charging. */
export function elapsedText(startIso: string, endIso: string | null | undefined, now = Date.now()): string {
  const m = minutesBetween(startIso, endIso, now);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** The same in words, for screen readers and sentences: "1 hour 42 minutes", "less than a minute". */
export function durationWords(startIso: string, endIso: string | null | undefined, now = Date.now()): string {
  const m = minutesBetween(startIso, endIso, now);
  if (m < 1) return 'less than a minute';
  const h = Math.floor(m / 60);
  const rest = m % 60;
  const hours = h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : '';
  const minutes = rest ? `${rest} ${rest === 1 ? 'minute' : 'minutes'}` : '';
  return [hours, minutes].filter(Boolean).join(' ');
}

/* ------------------------------------------------------- Session figures */

/** "23.40 kWh": energy always shows 2 decimals. */
export const kwhText = (kwh: number) =>
  `${kwh.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kWh`;

/** "RWF 10,530": whole francs. */
export const rwfText = (amount: number) => `RWF ${Math.round(amount).toLocaleString('en-US')}`;

/** "48.2 kW". */
export const kwText = (kw: number) =>
  `${kw.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kW`;

/** "358.1 V". */
export const voltText = (v: number) => `${v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} V`;

/** "36.0 A". */
export const ampText = (a: number) => `${a.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} A`;

/**
 * Where the charge was started: on the charger itself, or by an attendant
 * from the Relai app. Charges are started by hand at the charger for now, so
 * the charger's card number (id_tag) means nothing yet and is not shown.
 */
export const startedFromText = (s: Pick<ChargingSession, 'started_from_app'>): string =>
  s.started_from_app ? 'The Relai app' : 'The charger';

/** "RWF 450 per kWh". */
export const pricePerKwh = (price: number) => `RWF ${price.toLocaleString('en-US')} per kWh`;

/** The badge on a connector whose charge has finished: "Finished · collect RWF 10,530". */
export const finishedText = (s: Pick<ChargingSession, 'amount'>) => `Finished · collect ${rwfText(s.amount)}`;

export interface Figure {
  label: string;
  value: string;
  /** What a screen reader says instead, when the value reads badly aloud ("1:42"). */
  spoken?: string;
}

/**
 * A charge in progress, as the card shows it: energy and money so far, power,
 * the battery, voltage and current when the charger reports them, and how
 * long it has been charging.
 */
export function liveFigures(
  s: Pick<ChargingSession, 'kwh' | 'amount' | 'power_kw' | 'soc_percent' | 'voltage_v' | 'current_a' | 'started_at'>,
  now = Date.now(),
): Figure[] {
  return [
    { label: 'Energy', value: kwhText(s.kwh) },
    { label: 'Amount', value: rwfText(s.amount) },
    { label: 'Power', value: s.power_kw === null ? 'No reading' : kwText(s.power_kw) },
    ...(s.soc_percent === null ? [] : [{ label: 'Battery', value: `${Math.round(s.soc_percent)}%` }]),
    ...(s.voltage_v == null ? [] : [{ label: 'Voltage', value: voltText(s.voltage_v) }]),
    ...(s.current_a == null ? [] : [{ label: 'Current', value: ampText(s.current_a) }]),
    { label: 'Charging for', value: elapsedText(s.started_at, null, now), spoken: durationWords(s.started_at, null, now) },
  ];
}

/* ------------------------------------------------------------- Polling */

/*
 * With live updates (useLive) the API says the moment a station's chargers
 * change, so a poll only catches what they missed. Without them (the socket is
 * down, or an API from before them), views poll often instead.
 */
/** Live updates working: a safety net. */
export const SAFETY_POLL_MS = 30_000;
/** No live updates, while a charge is open. */
export const OPEN_POLL_MS = 3_000;
/** No live updates, nothing open. */
export const IDLE_POLL_MS = 5_000;

/** Whether any connector of these chargers is charging or has a session waiting for payment. */
export const hasOpenSession = (chargers: Array<Pick<ChargePoint, 'connectors'>>) =>
  chargers.some((cp) => cp.connectors.some((c) => isOpenSession(c.session)));

/**
 * How often to refresh the charger list: every 30 seconds with live updates;
 * without them every 3 seconds while a charge is open, every 5 otherwise.
 */
export const sessionPollMs = (chargers: Array<Pick<ChargePoint, 'connectors'>>, live = false) =>
  live ? SAFETY_POLL_MS : hasOpenSession(chargers) ? OPEN_POLL_MS : IDLE_POLL_MS;

/**
 * How often to refresh an open session view while it charges or waits for
 * payment: every 30 seconds with live updates, every 3 without. Once only
 * after that, as a closed session no longer changes.
 */
export const sessionViewPollMs = (status: string, live = false): number | null =>
  status === 'charging' || status === 'awaiting_payment' ? (live ? SAFETY_POLL_MS : OPEN_POLL_MS) : null;

/* ------------------------------------------------------------- Session times */

/** "30 Nov, 10:02", in Kigali: when a session in the list started. */
export const sessionWhen = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Africa/Kigali',
  }).format(new Date(iso));

/** "10:02", or "10:02:15" with seconds, in Kigali. */
export const kigaliClock = (at: string | number, seconds = false) =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' as const } : {}),
    hourCycle: 'h23',
    timeZone: 'Africa/Kigali',
  }).format(new Date(at));

/* ------------------------------------------------------------- The chart */

export interface ChartPoint {
  /** Epoch ms. */
  at: number;
  kwh: number | null;
  kw: number | null;
  soc: number | null;
  volts: number | null;
  amps: number | null;
}

/** The readings to plot, oldest first, without any the chart cannot place. */
export function chartPoints(samples: SessionSample[] | null | undefined): ChartPoint[] {
  return (samples ?? [])
    .map((x) => ({ at: Date.parse(x.at), kwh: x.kwh, kw: x.power_kw, soc: x.soc_percent, volts: x.voltage_v ?? null, amps: x.current_a ?? null }))
    .filter((p) => Number.isFinite(p.at) && (p.kwh !== null || p.kw !== null))
    .sort((a, b) => a.at - b.at);
}

/** At most `max` rows, evenly spread and always keeping the first and the last. */
export function thinRows<T>(rows: T[], max = 60): T[] {
  if (rows.length <= max) return rows;
  const step = (rows.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => rows[Math.round(i * step)]);
}

/**
 * The chart in one or two sentences, for the screen reader and for anyone who
 * reads rather than looks: how much, how long, the highest power, the battery.
 */
export function chartSummary(
  s: Pick<ChargingSession, 'status' | 'kwh' | 'power_kw' | 'started_at' | 'stopped_at'>,
  points: ChartPoint[],
  now = Date.now(),
): string {
  const charging = s.status === 'charging';
  if (points.length === 0) {
    return charging
      ? 'No meter readings yet. The charger sends one every 10 to 15 seconds.'
      : 'The charger sent no meter readings for this session.';
  }
  const powers = points.map((p) => p.kw).filter((k): k is number => k !== null);
  const peak = powers.length ? Math.max(...powers) : null;
  const socs = points.map((p) => p.soc).filter((v): v is number => v !== null);
  const battery = socs.length >= 2 ? ` The battery went from ${Math.round(socs[0])}% to ${Math.round(socs[socs.length - 1])}%.` : '';
  const duration = durationWords(s.started_at, s.stopped_at, now);
  if (charging) {
    const power = [
      s.power_kw === null ? null : `Power is ${kwText(s.power_kw)} now`,
      peak === null ? null : `${s.power_kw === null ? 'Power' : 'it'} has peaked at ${kwText(peak)}`,
    ]
      .filter(Boolean)
      .join('; ');
    return `${kwhText(s.kwh)} so far in ${duration}, since ${kigaliClock(s.started_at)}.${power ? ` ${power}.` : ''}${battery}`;
  }
  const span = s.stopped_at ? `, from ${kigaliClock(s.started_at)} to ${kigaliClock(s.stopped_at)}` : '';
  const power = peak === null ? '' : ` Power peaked at ${kwText(peak)}.`;
  return `${kwhText(s.kwh)} in ${duration}${span}.${power}${battery}`;
}

/* ------------------------------------------------------------- Payment */

/*
 * The attendant takes the payment in the app: they take the charge (only one
 * attendant can hold it), then record it as paid or not paid. A station
 * manager or company admin can mark a charge waiting for payment as not paid,
 * and void a test charge, a 0 kWh charge or one the charger never stopped. A
 * paid charge is undone through its sale.
 */

export const REASON_MIN = 5;
export const REASON_MAX = 500;

/** Null when the reason will do; otherwise what to change. */
export function checkReason(text: string): string | null {
  const v = text.trim();
  if (v.length < REASON_MIN) return `Give a reason of at least ${REASON_MIN} characters.`;
  if (v.length > REASON_MAX) return `Keep the reason to ${REASON_MAX} characters.`;
  return null;
}

/** Void: for a test charge, a 0 kWh charge or one the charger never stopped. Returns the session as it is now. */
export const voidSession = (id: string, reason: string) =>
  api.post(`/charging-sessions/${id}/void`, { reason: reason.trim() }).then((r) => r.data as ChargingSession);

/** Not paid: the driver left without paying, say. Returns the session as it is now. */
export const markUnpaid = (id: string, reason: string) =>
  api.post(`/charging-sessions/${id}/unpaid`, { reason: reason.trim() }).then((r) => r.data as ChargingSession);

/** A manager can void a charge until it is paid; a paid one is undone through its sale. */
export const canVoid = (s: Pick<ChargingSession, 'status'>) =>
  s.status === 'charging' || s.status === 'awaiting_payment' || s.status === 'unpaid';

/** Only a finished charge waiting for payment can be marked not paid. */
export const canMarkUnpaid = (s: Pick<ChargingSession, 'status'>) => s.status === 'awaiting_payment';

/** "Aline Uwase", or the fallback when there is nobody or the name is missing. */
export const personName = (p: SessionPerson | null | undefined, fallback = 'Someone') => p?.name?.trim() || fallback;

/** "Taken by Aline Uwase" while an attendant holds a charge that is still open; null otherwise. */
export function takenByText(s: Pick<ChargingSession, 'status' | 'claimed_by'>): string | null {
  if (!isOpenSession(s) || !s.claimed_by) return null;
  return `Taken by ${personName(s.claimed_by, 'an attendant')}`;
}

/** "MoMo", "Prepaid balance": how a sale was paid, in words. */
export const payWord = (method: string) => PAY[method] ?? method;

const whoSaid = (who: SessionPerson | null | undefined, text: string | null | undefined) => {
  const reason = text?.trim() || null;
  if (!who) return reason;
  return reason ? `${personName(who)}: ${reason}` : personName(who);
};

/**
 * The line under a session's status in a list: who holds it while it is open,
 * how it was paid and by whom, or who closed it without payment and why.
 */
export function sessionNote(
  s: Pick<ChargingSession, 'status' | 'claimed_by' | 'sale' | 'resolved_by' | 'unpaid_reason' | 'void_reason'>,
): string | null {
  switch (s.status) {
    case 'charging':
    case 'awaiting_payment':
      return takenByText(s);
    case 'paid': {
      const who = s.resolved_by ?? s.claimed_by;
      return [s.sale ? payWord(s.sale.payment_method) : null, who ? personName(who) : null].filter(Boolean).join(' · ') || null;
    }
    case 'unpaid':
      return whoSaid(s.resolved_by ?? s.claimed_by, s.unpaid_reason);
    case 'void':
      return whoSaid(s.resolved_by, s.void_reason);
    default:
      return null;
  }
}

export interface PaymentFact {
  label: string;
  value: string;
  /** Takes the whole row: a reason. */
  wide?: boolean;
}

/**
 * Who holds a charge and how it ended, as the session view lists it: taken by
 * whom and when; then how it was paid, or who marked it not paid or voided it,
 * when and why.
 */
export function paymentFacts(s: ChargingSession): PaymentFact[] {
  const facts: PaymentFact[] = [];
  if (s.claimed_by) {
    facts.push({ label: 'Taken by', value: personName(s.claimed_by, 'An attendant') });
    if (s.claimed_at) facts.push({ label: 'Taken at', value: kigaliExact(s.claimed_at) });
  } else if (isOpenSession(s)) {
    facts.push({ label: 'Taken by', value: 'Nobody yet' });
  }
  const at = (label: string) => (s.resolved_at ? [{ label, value: kigaliExact(s.resolved_at) }] : []);
  switch (s.status) {
    case 'paid': {
      if (s.sale) {
        facts.push({ label: 'Paid with', value: payWord(s.sale.payment_method) });
        facts.push({ label: 'Sale amount', value: rwfText(s.sale.total_amount) });
      }
      const when = s.resolved_at ?? s.sale?.timestamp;
      if (when) facts.push({ label: 'Paid at', value: kigaliExact(when) });
      if (s.resolved_by && s.resolved_by.id !== s.claimed_by?.id) facts.push({ label: 'Recorded by', value: personName(s.resolved_by) });
      break;
    }
    case 'unpaid':
      facts.push({ label: 'Marked not paid by', value: personName(s.resolved_by ?? s.claimed_by) }, ...at('Marked at'));
      facts.push({ label: 'Reason', value: s.unpaid_reason?.trim() || 'No reason recorded', wide: true });
      break;
    case 'void':
      facts.push({ label: 'Voided by', value: personName(s.resolved_by) }, ...at('Voided at'));
      facts.push({ label: 'Reason', value: s.void_reason?.trim() || 'No reason recorded', wide: true });
      break;
  }
  return facts;
}

const EBM: Record<string, { label: string; tone: StatusTone }> = {
  signed: { label: 'Signed by RRA', tone: 'success' },
  pending: { label: 'Waiting for RRA', tone: 'warning' },
  sending: { label: 'Waiting for RRA', tone: 'warning' },
  failed: { label: 'RRA did not sign it', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

/** A sale's EBM receipt in words, as the Tax and EBM page says them. */
export const ebmLook = (status: string): { label: string; tone: StatusTone } => EBM[status] ?? { label: status, tone: 'neutral' };

/** Transactions on the Kigali day of the sale, with the sale open. */
export function saleHref(sale: Pick<SessionSale, 'id' | 'timestamp'>): string {
  const day = ymd(Date.parse(sale.timestamp));
  return transactionsHref({ from: day, to: day, sale: sale.id, at: sale.timestamp });
}

/**
 * How long a finished charge has waited for payment: "42 minutes",
 * "1 hour 5 minutes", "3 days 2 hours".
 */
export function waitedWords(sinceIso: string, now = Date.now()): string {
  const m = minutesBetween(sinceIso, null, now);
  if (m < 24 * 60) return durationWords(sinceIso, null, now);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return [`${d} ${d === 1 ? 'day' : 'days'}`, h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : ''].filter(Boolean).join(' ');
}

/* ------------------------------------------------------ A day's charges */

/** The most sessions one request returns. */
export const DAY_SESSION_LIMIT = 200;

/**
 * A report day for the API's `from`/`to`, which filter on when the charge
 * started (from, up to but not including to): midnight to midnight Kigali time,
 * the day the reconciliation report counts, so the charging lists on that
 * page cover the same hours as the pump report. The "+" is sent encoded
 * (%2B), as the API client encodes every query value.
 */
export function dayRange(day: string): { from: string; to: string } {
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { from: `${day}T00:00:00+02:00`, to: `${next}T00:00:00+02:00` };
}

/** One day's charges at a station that are waiting for payment, or were not paid. Newest first. */
export const getDaySessions = (stationId: string, status: 'awaiting_payment' | 'unpaid', day: string) =>
  api
    .get('/charging-sessions', {
      params: { station_id: stationId, status, ...dayRange(day), limit: DAY_SESSION_LIMIT },
      ...FRESH,
    })
    .then((r) => (r.data as { data?: ChargingSession[] }).data ?? []);

export interface UnpaidGroup {
  /** The person's id, or '' for charges nobody held. */
  key: string;
  person: SessionPerson | null;
  sessions: ChargingSession[];
  amount: number;
  kwh: number;
}

/**
 * Charges not paid, per attendant: the one who held the charge, or, when
 * nobody took it, whoever marked it not paid. The largest total comes first;
 * the person's charges keep their order.
 */
export function unpaidByAttendant(sessions: ChargingSession[]): UnpaidGroup[] {
  const groups = new Map<string, UnpaidGroup>();
  for (const s of sessions) {
    const person = s.claimed_by ?? s.resolved_by ?? null;
    const key = person?.id ?? '';
    const g = groups.get(key) ?? { key, person, sessions: [], amount: 0, kwh: 0 };
    g.sessions.push(s);
    g.amount += s.amount;
    g.kwh = Math.round((g.kwh + s.kwh) * 100) / 100;
    groups.set(key, g);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(!a.person) - Number(!b.person) ||
      b.amount - a.amount ||
      personName(a.person).localeCompare(personName(b.person)),
  );
}

/** "Charger 1 · connector 2". */
export const sessionPlace = (s: Pick<ChargingSession, 'charger_name' | 'connector_id'>) =>
  `${s.charger_name || 'Charger'} · connector ${s.connector_id}`;

/* ------------------------------------------------ Delivered against sold */

/** One connector's kWh for a report day, or the station's; kWh have 2 decimals. */
export interface EnergyFigures {
  /** What the chargers delivered: the charges started that day, not void. */
  delivered_kwh: number;
  /** The sales that paid those charges, whenever paid, and sales typed by hand that day. */
  sold_kwh: number;
  /** Sold through a charge. */
  paid_kwh: number;
  /** Sold by hand on a charger connector, with no charge. */
  typed_kwh: number;
  /** Charges still charging or waiting for payment. */
  waiting_kwh: number;
  /** Charges marked not paid. */
  unpaid_kwh: number;
  /** Delivered minus sold: positive when more was delivered than sold. */
  difference_kwh: number;
  sessions: number;
  sales: number;
}

export interface EnergyConnector extends EnergyFigures {
  pump_id: string;
  pump_number: number | null;
  charger_name: string | null;
  connector_id: number | null;
}

/** GET /charging-sessions/energy-check: connectors with nothing that day are left out. */
export interface EnergyCheck {
  date: string;
  from: string;
  to: string;
  station_id: string;
  totals: EnergyFigures;
  connectors: EnergyConnector[];
}

const NO_ENERGY: EnergyFigures = {
  delivered_kwh: 0,
  sold_kwh: 0,
  paid_kwh: 0,
  typed_kwh: 0,
  waiting_kwh: 0,
  unpaid_kwh: 0,
  difference_kwh: 0,
  sessions: 0,
  sales: 0,
};

/**
 * The report day's kWh delivered by the station's chargers against kWh sold,
 * per connector: midnight to midnight Kigali time, the day reconciliation counts.
 */
export const getEnergyCheck = (stationId: string, date: string) =>
  api.get('/charging-sessions/energy-check', { params: { station_id: stationId, date }, ...FRESH }).then((r) => {
    const d = (r.data ?? {}) as Partial<EnergyCheck>;
    return { ...d, totals: { ...NO_ENERGY, ...d.totals }, connectors: Array.isArray(d.connectors) ? d.connectors : [] } as EnergyCheck;
  });

const hundredths = (n: number) => Math.round(n * 100) / 100;

/** "+4.20 kWh", "−2.00 kWh", "0.00 kWh". */
export function signedKwh(n: number): string {
  const v = hundredths(n);
  if (v === 0) return kwhText(0);
  return `${v < 0 ? '−' : '+'}${kwhText(Math.abs(v))}`;
}

/**
 * What explains a difference between delivered and sold, in words: charges
 * still waiting for payment and charges not paid were delivered but not sold;
 * sales typed by hand were sold with no charge. Whatever is left is "not
 * explained". Empty when there is nothing to say.
 */
export function energyReasons(f: Pick<EnergyFigures, 'difference_kwh' | 'waiting_kwh' | 'unpaid_kwh' | 'typed_kwh'>): string[] {
  const reasons: string[] = [];
  if (f.waiting_kwh > 0) reasons.push(`${kwhText(f.waiting_kwh)} still waiting for payment`);
  if (f.unpaid_kwh > 0) reasons.push(`${kwhText(f.unpaid_kwh)} not paid`);
  if (f.typed_kwh > 0) reasons.push(`${kwhText(f.typed_kwh)} typed by hand`);
  const rest = hundredths(f.difference_kwh - f.waiting_kwh - f.unpaid_kwh + f.typed_kwh);
  if (rest !== 0) reasons.push(`${kwhText(Math.abs(rest))} not explained`);
  return reasons;
}

/** "Charger 1 · connector 2", or the connector's number when the charger is unknown. */
export function energyPlace(c: Pick<EnergyConnector, 'charger_name' | 'connector_id' | 'pump_number'>): string {
  if (c.connector_id !== null && c.connector_id !== undefined) {
    return sessionPlace({ charger_name: c.charger_name ?? '', connector_id: c.connector_id });
  }
  return c.pump_number === null || c.pump_number === undefined ? 'A charger connector' : `Number ${c.pump_number}`;
}
