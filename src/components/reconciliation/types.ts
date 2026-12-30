import api from '@/lib/api';
import type { ShiftTankRestock, TankProduct } from '@/types';

export interface Decision {
  id: string;
  pumpId: string;
  shiftId: string | null;
  decision: 'explained' | 'flagged';
  note: string;
  attendant: { id: string; name: string | null } | null;
  decidedBy: { id: string; name: string | null };
  decidedAt: string;
}

/**
 * One fuel of a pump read by index over the report day. The index is the pump's
 * running total of litres for that fuel, read when each shift starts and ends.
 */
export interface PumpLineMeter {
  /** GASOLINE or DIESEL. */
  product: string;
  /** The index when the day's first shift on it opened, and when its last one closed. */
  opening: number | null;
  closing: number | null;
  /** Litres by index: what went through the pump during shifts. Null while a closing index is missing. */
  metered: number | null;
  /** Litres sold in the app. */
  sold: number;
  /** metered − sold: the other way round from the line's volumeDifference (recorded − metered). Shown with `meterVariance`. */
  difference: number | null;
  /** Litres the index moved between shifts that day: a shift opened at another index than the last one closed at. */
  offShift: number;
}

export interface PumpLine {
  pumpId: string;
  pumpNumber: number;
  /** A connector of an OCPP charger: its charger and connector number, to read "Charger 8 · connector 2". Null otherwise; absent on older responses. */
  chargerName?: string | null;
  connectorId?: number | null;
  productType: string;
  /** What the pump sells, one meter for all of it; absent on reports from before dual pumps. */
  productTypes?: string[];
  unit: 'L' | 'KWH';
  quantity: number;
  expectedRevenue: number;
  expectedBasis: 'metered' | 'sales';
  recordedRevenue: number;
  difference: number;
  outcome: 'review' | 'matched' | 'offline';
  /** off_shift: a fuel's index moved more than 0.5 L between two shifts, with nobody on the pump (see meters[].offShift). */
  reviewReason: 'variance' | 'readings_missing' | 'off_shift' | null;
  openingReading: number | null;
  closingReading: number | null;
  meteredQuantity: number | null;
  volumeDifference: number | null;
  readingsComplete: boolean;
  outOfService: boolean;
  resolution: Decision | null;
  /**
   * How its fuel was checked: by its own meter, or by the station's tank on a
   * day read per fuel (see Report.tank), when the meter fields are null.
   * Absent on older reports: meter.
   */
  measuredBy?: 'meter' | 'tank';
  /**
   * Its fuels one by one, on a day the pump was read by index: the line's own
   * quantities then cover the fuels together. Absent or empty for a charger,
   * a day read by tank, and reports from before indexes.
   */
  meters?: PumpLineMeter[];
}

/** One fuel's tank over the report day, on a day the station read its fuel by tank. */
export interface ReportTank {
  product: TankProduct;
  unit: 'L';
  opening: number | null;
  closing: number | null;
  sold: number;
  delivered: number;
  /** The day's readings against what sales explain. Negative means fuel left the tank without a sale. */
  difference: number | null;
  outcome: 'review' | 'matched';
  /** "Gasoline 38 L short", when in review. */
  review_reason: string | null;
  restocks: ShiftTankRestock[];
}

/** GET /reconciliation/:stationId/:date */
export interface Report {
  id: string;
  stationId: string;
  date: string;
  expectedRevenue: number;
  recordedRevenue: number;
  difference: number;
  expectedBasis: 'metered' | 'sales' | 'mixed';
  status: 'BALANCED' | 'DISCREPANCY';
  pumpBreakdown: PumpLine[];
  /** One line per fuel on a day read by tank; empty (or absent, on older reports) on a day read pump by pump. */
  tank?: ReportTank[];
  /**
   * prepaid: paid before the sale (a balance or a prepaid voucher). onAccount: billed
   * after it, on an invoice (INVOICE). Neither is cash in the till.
   */
  paymentBreakdown: Array<{ method: string; count: number; amount: number; prepaid?: boolean; onAccount?: boolean }>;
  /** RWF taken off list prices by membership cards and promo vouchers; absent on older reports. */
  discounts?: { total: number; card: number; promo: number; card_sales: number; promo_sales: number };
  /** Sales paid two ways; each part is in its own payment row. */
  splitSales?: number;
  attendantBreakdown: Array<{
    attendantId: string;
    attendantName: string;
    transactionCount: number;
    liters: number;
    kwh: number;
    revenue: number;
  }>;
  totalLiters: number;
  totalKwh: number;
  totalTransactions: number;
  shiftCount: number | null;
  volumeDifference: { liters: number; kwh: number };
  tolerance: number;
  unresolvedCount: number;
  decisions: Decision[];
  reviewedAt: string | null;
  reviewedBy: { id: string; name: string | null } | null;
  generatedAt: string | null;
}

/** GET /reconciliation/:stationId/:date/pumps/:pumpId/shifts */
export interface PumpShifts {
  pumpId: string;
  pumpNumber: number;
  label: string;
  unit: 'L' | 'KWH';
  date: string;
  shifts: Array<{
    shiftId: string | null;
    attendant: { id: string; name: string | null } | null;
    startedAt: string | null;
    endedAt: string | null;
    shiftOpen: boolean;
    openingReading: number | null;
    closingReading: number | null;
    meteredQuantity: number | null;
    recordedQuantity: number;
    sales: number;
    recordedRevenue: number;
    volumeDifference: number | null;
    readingsComplete: boolean;
    /** Each fuel's index on this shift, for a pump read by index, when the API sends it. Absent otherwise. */
    meters?: PumpLineMeter[];
  }>;
}

/** 404 means there is no report for that day yet, which the page offers to generate. */
export async function getReport(stationId: string, date: string): Promise<Report | null> {
  try {
    return (await api.get(`/reconciliation/${stationId}/${date}`)).data as Report;
  } catch (err) {
    if (err instanceof Error && /No reconciliation report/i.test(err.message)) return null;
    throw err;
  }
}

export const generateReport = (stationId: string, date: string) =>
  api.post(`/reconciliation/${stationId}/generate`, {}, { params: { date } }).then((r) => r.data as Report);

export const getPumpShifts = (stationId: string, date: string, pumpId: string) =>
  api.get(`/reconciliation/${stationId}/${date}/pumps/${pumpId}/shifts`).then((r) => r.data as PumpShifts);

export const decide = (
  stationId: string,
  date: string,
  body: { pump_id: string; shift_id?: string; decision: 'explained' | 'flagged'; note: string },
) => api.post(`/reconciliation/${stationId}/${date}/decisions`, body).then((r) => r.data as Decision);

export const markReviewed = (stationId: string, date: string) =>
  api.post(`/reconciliation/${stationId}/${date}/review`).then((r) => r.data as Report);

/** The latest report's day for a station, or null when it has none. */
export async function latestReportDate(stationId: string): Promise<string | null> {
  const rows = (await api.get(`/reconciliation/${stationId}`)).data as Array<{ date: string }>;
  return rows[0]?.date ?? null;
}
