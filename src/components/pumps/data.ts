import api from '@/lib/api';

export interface Maintenance {
  id: string;
  pumpId: string;
  pumpNumber: number | null;
  startedAt: string;
  startedBy: string | null;
  reason: string;
  endedAt: string | null;
  endedBy: string | null;
  resolution: string | null;
}

/** GET /pumps/live, one row */
export interface Point {
  id: string;
  pump_number: number;
  /** The first of `product_types`; the only field on responses from before dual pumps. */
  product_type: string;
  /** What it sells, in the usual order: ["GASOLINE", "DIESEL"] for a dual pump. Read with `pumpProducts`. */
  product_types?: string[];
  unit: 'L' | 'KWH';
  kind: 'pump' | 'charger';
  connector_type: string | null;
  power_kw: number | null;
  status: 'in_use' | 'idle' | 'charging' | 'available' | 'offline';
  in_open_shift: boolean;
  last_sale_at: string | null;
  today: { quantity: number; revenue: number; sales: number };
  last_reading: number | null;
  price_per_unit: number | null;
  maintenance: Maintenance | null;
  /** The OCPP charger this connector belongs to; null for a pump or a charger set up by hand. Absent on older responses. */
  charge_point_id?: string | null;
  /** Its connector number on that charger: 1, 2. */
  ocpp_connector_id?: number | null;
  /** That charger's name, to call the connector "Charger 8 · connector 2". */
  charger_name?: string | null;
  /** What the charger last reported for it: "Charging", "Faulted". */
  ocpp_status?: string | null;
}

/** A fuel a pump sells by index. */
export type MeterProduct = 'GASOLINE' | 'DIESEL';

/**
 * GET /pumps/meters, one row: the last index known for one fuel of a fuel pump.
 * The index is the pump's running total of litres for that fuel; the next shift
 * opens from it. `reading` is null until a shift or a manager has given one.
 */
export interface PumpMeter {
  pump_id: string;
  pump_number: number;
  product: MeterProduct;
  reading: number | null;
  read_at: string | null;
  /**
   * An open shift is reading this pump and fuel right now: the pump has moved on
   * from `reading`, and the API refuses to set its index (409) until that shift
   * ends. Absent on an API from before it said so.
   */
  in_use?: boolean;
}

export interface PumpSeries {
  pumpId: string;
  days: Array<{ day: string; sales: number; revenue: number; quantity: number }>;
  totals: { sales: number; revenue: number; quantity: number };
}

export const getPoints = (stationId: string) =>
  api.get('/pumps/live', { params: { stationId } }).then((r) => r.data as Point[]);
export const getLog = (stationId: string) =>
  api.get('/pumps/maintenance', { params: { stationId, limit: 100 } }).then((r) => r.data as Maintenance[]);
export const startMaintenance = (pumpId: string, reason: string) =>
  api.post(`/pumps/${pumpId}/maintenance`, { reason }).then((r) => r.data as Maintenance);
export const endMaintenance = (pumpId: string, resolution?: string) =>
  api.post(`/pumps/${pumpId}/maintenance/end`, resolution ? { resolution } : {}).then((r) => r.data as Maintenance);
export const getSeries = (pumpId: string, from: string, to: string) =>
  api.get(`/analytics/pump/${pumpId}/series`, { params: { from, to } }).then((r) => r.data as PumpSeries);
export const nextNumber = (stationId: string) =>
  api.get('/pumps/next-number', { params: { stationId } }).then((r) => (r.data as { nextNumber: number }).nextNumber);
/** Adds a fuel pump. A charger is added with Connect a charger: the API refuses an EV product here. */
export const addPoint = (body: { station_id: string; pump_number: number; product_types: string[] }) =>
  api.post('/pumps', body);

/** Every fuel pump's index per fuel, whatever the pump's status, by pump number then Gasoline, Diesel. */
export const getMeters = (stationId: string) =>
  api.get('/pumps/meters', { params: { station_id: stationId } }).then((r) => r.data as PumpMeter[]);
/** Sets a pump's current index for the fuels listed: the first setup, or a correction after a meter change. */
export const setMeters = (pumpId: string, body: { meters: Array<{ product: MeterProduct; reading: number }>; reason?: string }) =>
  api.put(`/pumps/${pumpId}/meters`, body).then((r) => r.data as PumpMeter[]);
