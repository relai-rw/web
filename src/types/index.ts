export interface Company {
  id: string;
  name: string;
  country?: string;
  address?: string;
  phone?: string;
  email?: string;
  logoUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Station {
  id: string;
  companyId: string;
  /** Present when API joins companies (e.g. superadmin list). */
  companyName?: string;
  name: string;
  location: string;
  address?: string;
  phone?: string;
  latitude?: number;
  longitude?: number;
  /** What the site sells: liquid fuel, EV charging, or both. */
  stationType?: StationType;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StationType = 'FUEL' | 'EV' | 'HYBRID';

export type FuelType = 'GASOLINE' | 'DIESEL';

/** EV products. EV_DC_FAST is EV charging, the one sold now; EV_AC and EV_DC_ULTRA are retired and stay for old rows. */
export type EvProductType = 'EV_AC' | 'EV_DC_FAST' | 'EV_DC_ULTRA';

/** Anything a station sells, measured in liters (fuel) or kWh (EV). */
export type ProductType = FuelType | EvProductType;
export type ProductUnit = 'L' | 'KWH';

export type ConnectorType = 'TYPE2' | 'CCS' | 'CHADEMO' | 'GBT' | 'TESLA';

export type PumpFuelType = ProductType;
export type PumpStatus = 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE';

export interface Pump {
  id: string;
  stationId: string;
  pumpNumber: number;
  /** The first of productTypes. */
  productType: ProductType;
  /** What it sells, through one meter: ["GASOLINE", "DIESEL"] for a dual pump. Absent on older responses. */
  productTypes?: ProductType[];
  /** Legacy alias for productType. */
  fuelType: ProductType;
  /** EV charge points only. */
  connectorType?: ConnectorType | null;
  /** EV charge points only: rated output in kW. */
  powerKw?: number | null;
  status: PumpStatus;
  currentAttendantId?: string;
  currentAttendant?: User;
  createdAt: string;
  updatedAt: string;
}

export type UserRole = 'ADMIN' | 'MANAGER' | 'ATTENDANT';

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role: UserRole;
  stationId?: string;
  station?: Station;
  companyId?: string;
  /** When API joins companies (e.g. superadmin user list). */
  companyName?: string;
  isActive: boolean;
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Shift {
  id: string;
  attendantId: string;
  attendant?: User;
  stationId: string;
  pumpId: string;
  pump?: Pump;
  startTime: string;
  endTime?: string;
  startMeterReading: number;
  endMeterReading?: number;
  status: 'ACTIVE' | 'COMPLETED';
  totalLiters?: number;
  totalKwh?: number;
  totalRevenue?: number;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethod = 'CASH' | 'CARD' | 'MOMO' | 'CHEQUE' | 'CREDIT';

export interface Transaction {
  id: string;
  stationId: string;
  pumpId: string;
  pump?: Pump;
  attendantId: string;
  attendant?: User;
  shiftId?: string;
  vehiclePlate?: string;
  customerPhone?: string;
  productType: ProductType;
  /** Legacy alias for productType. */
  fuelType: ProductType;
  unit: ProductUnit;
  /** Liters dispensed or kWh delivered — read together with `unit`. */
  quantity: number;
  unitPrice: number;
  /** Legacy aliases; equal to quantity/unitPrice. */
  liters: number;
  pricePerLiter: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  isFlagged: boolean;
  flagReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FuelPrice {
  id: string;
  stationId?: string;
  companyId?: string;
  productType: ProductType;
  /** Legacy alias for productType. */
  fuelType: ProductType;
  unit: ProductUnit;
  /** RWF per liter, or per kWh for EV charging. */
  price: number;
  previousPrice?: number;
  effectiveDate: string;
  changedById: string;
  changedBy?: { id: string; name: string };
  createdAt: string;
}

export interface AttendantReconciliation {
  attendantId: string;
  attendantName: string;
  transactionCount: number;
  liters: number;
  kwh: number;
  revenue: number;
}

export interface ReconciliationReport {
  id: string;
  stationId: string;
  station?: Station;
  date: string;
  expectedRevenue: number;
  recordedRevenue: number;
  difference: number;
  status: 'BALANCED' | 'DISCREPANCY';
  pumpBreakdown: PumpReconciliation[];
  paymentBreakdown: PaymentBreakdown[];
  attendantBreakdown?: AttendantReconciliation[];
  totalLiters?: number;
  totalKwh?: number;
  generatedAt?: string;
  generatedById?: string;
  generatedBy?: User;
  notes?: string;
  createdAt?: string;
}

export interface PumpReconciliation {
  pumpId: string;
  pumpNumber: number;
  /** A connector of an OCPP charger: its charger and connector number. Null otherwise; absent on older responses. */
  chargerName?: string | null;
  connectorId?: number | null;
  productType: ProductType;
  /** Legacy alias for productType. */
  fuelType: ProductType;
  unit: ProductUnit;
  /** Liters or kWh — read together with `unit`. */
  quantity: number;
  litersDispensed: number;
  kwhDelivered: number;
  expectedRevenue: number;
  recordedRevenue: number;
  difference: number;
  status: 'BALANCED' | 'DISCREPANCY';
  /**
   * From the pump's own totaliser: closing minus opening across the day's shifts.
   * null when a shift left its closing reading unrecorded — unknown, not balanced.
   */
  meteredQuantity: number | null;
  /** Metered minus sold. Positive means fuel left the pump with no sale recorded. */
  variance: number | null;
  readingsComplete: boolean;
}

export interface PaymentBreakdown {
  method: PaymentMethod;
  count: number;
  amount: number;
}

export interface Notification {
  id: string;
  userId: string;
  stationId?: string;
  /** The API's own names (reconciliation_discrepancy, shift_overtime…); old rows carry ALERT and the like. */
  type: 'ALERT' | 'INFO' | 'WARNING' | 'SUCCESS' | (string & {});
  title: string;
  message: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface DashboardStats {
  totalRevenue: number;
  totalLiters: number;
  /** Liters from gasoline-class fuel (API aggregates non-diesel as gasoline). */
  gasolineLiters: number;
  dieselLiters: number;
  /** Electricity delivered. Kept apart from liters — different unit. */
  totalKwh: number;
  totalTransactions: number;
  activePumps: number;
  totalPumps: number;
  revenueByHour: { hour: string; revenue: number; liters: number; kwh: number }[];
}

export interface AttendantReport {
  attendantId: string;
  attendantName: string;
  phone?: string | null;
  isActive?: boolean;
  createdAt?: string | null;
  totalTransactions: number;
  totalLiters: number;
  totalKwh: number;
  totalRevenue: number;
  cashAmount: number;
  cardAmount: number;
  momoAmount: number;
}

export interface PumpReport {
  date: string;
  pumpId: string;
  pumpNumber: number;
  productType: ProductType;
  /** Legacy alias for productType. */
  fuelType: ProductType;
  unit: ProductUnit;
  /** Liters or kWh — read together with `unit`. */
  quantityDispensed: number;
  expectedRevenue: number;
  recordedRevenue: number;
  discrepancy: number;
}

export interface StationOverview {
  stationId: string;
  stationName: string;
  todayRevenue: number;
  todayTransactions: number;
  todayLiters: number;
  todayKwh: number;
  activePumps: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/* ------------------------------------------------------------------ Tanks */

/**
 * The fuels read as a tank: every pump of one fuel at a station draws from one
 * tank and shows the litres left in it, which go down with each sale.
 */
export type TankProduct = FuelType;

/** Where a tank reading came from; null on rows from before tank readings means a manager's count. */
export type TankReadingSource = 'manager' | 'shift_opening' | 'shift_closing' | 'restock_before' | 'restock_after';

/** One fuel's tank reading taken during a shift (GET /shifts/:id/summary, tank_readings). */
export interface TankReading {
  id: string;
  product: TankProduct;
  unit: 'L';
  reading: number;
  occurred_at: string;
  source: 'shift_opening' | 'shift_closing' | 'restock_after';
  /** The level expected just before it, from the previous reading, deliveries and sales; null without one. */
  expected: number | null;
  /** reading − expected. Negative means fuel left the tank without a sale. */
  difference: number | null;
}

/** A restock inside a shift, as its summary shows it. */
export interface ShiftTankRestock {
  id: string;
  reading_before: number;
  delivered_quantity: number | null;
  reading_after: number | null;
  /** reading_after − reading_before: what really went in. */
  received: number | null;
  /** received − delivered_quantity: against the delivery note. */
  note_difference: number | null;
}

/** One fuel over a shift (GET /shifts/:id/summary, tank). */
export interface ShiftTank {
  product: TankProduct;
  unit: 'L';
  opening: number | null;
  closing: number | null;
  /** The station's sales of this fuel during the shift. */
  sold: number;
  delivered: number;
  /** opening + delivered − sold, restocks allowed for. */
  expected_closing: number | null;
  /** The readings' differences in the shift. Negative means fuel left the tank without a sale. */
  difference: number | null;
  closing_status: 'RECORDED' | 'MISSING' | 'MISSING_AUTO_CLOSED';
  restocks: ShiftTankRestock[];
}

/**
 * The part of GET /shifts/:id/summary about tanks. A shift from before tank
 * readings has none (absent or empty): it was read pump by pump.
 */
export interface ShiftTankSummary {
  tank_readings?: TankReading[];
  tank?: ShiftTank[];
}
