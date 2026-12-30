import api from '@/lib/api';
import { KIGALI_OFFSET_MS } from '@/lib/kigali';
import { pointLabel } from '@/lib/product-types';
import type { StatusTone } from '@/components/ui';

/**
 * The Tax and EBM pages' data: VAT figures the API adds up in the database
 * (GET /vat/summary, /vat/report), each station's RRA EBM device and its
 * receipts (GET /ebm/...), and the platform's tax types (GET /tax-types).
 */

export type TaxType = 'A' | 'B' | 'C' | 'D';

export interface VatTotals {
  sales: number;
  /** Takings, VAT included: pump prices include VAT. */
  total: number;
  vat: number;
  excl_vat: number;
}

export interface EbmCounts {
  receipts: number;
  signed: number;
  /** Signed sales that still count (not undone). */
  sales_signed: number;
  waiting: number;
  failed: number;
  cancelled: number;
  refunds: number;
  refund_total: number;
  refund_vat: number;
}

export interface VatSummary {
  from: string;
  to: string;
  totals: VatTotals;
  days: Array<{ day: string; sales: number; total: number; vat: number }>;
  by_tax_type: Array<VatTotals & { tax_type: TaxType; tax_rate: number }>;
  by_product: Array<VatTotals & { product_type: string; tax_type: TaxType; tax_rate: number; unit: string; quantity: number }>;
  ebm: EbmCounts;
}

export type DeviceStatus = 'new' | 'active' | 'paused';

export interface StationVat extends VatTotals {
  station_id: string;
  name: string;
  ebm: { status: DeviceStatus | 'none'; environment: 'sandbox' | 'production' | null; bhf_id: string | null };
  /** Receipts RRA has not signed: waiting or failed. */
  unsigned: number;
}

export interface VatReport {
  month: string;
  from: string;
  to: string;
  /** False while the month is still going. */
  complete: boolean;
  totals: VatTotals;
  refunds: { receipts: number; total: number; vat: number };
  by_tax_type: VatSummary['by_tax_type'];
  by_station: StationVat[];
  unsigned: { total: number; data: Array<SaleReceipt & { station_name: string | null }> };
}

export type ReceiptStatus = 'pending' | 'sending' | 'signed' | 'failed' | 'cancelled';

/** One original EBM receipt with its sale (GET /ebm/sales). */
export interface SaleReceipt {
  receipt_id: string;
  transaction_id: string;
  station_id: string;
  /** The sale's time; for a refund, when the sale was undone. */
  at: string;
  sale_at: string;
  pump_number: number | null;
  /** A sale on a connector of an OCPP charger: its charger and connector number. Absent on older responses. */
  charger_name?: string | null;
  connector_id?: number | null;
  attendant_name: string | null;
  product_type: string | null;
  quantity: number;
  unit: string | null;
  total_amount: number;
  vat_amount: number;
  tax_type: string | null;
  tax_rate: number | null;
  payment_method: string | null;
  other_method: string | null;
  customer_name: string | null;
  card_number: number | null;
  voucher_code: string | null;
  voided_at: string | null;
  /** S: the sale. R: its refund, after an undo. */
  rcpt_ty_cd: 'S' | 'R';
  status: ReceiptStatus;
  invc_no: number | null;
  cur_rcpt_no: number | null;
  tot_rcpt_no: number | null;
  result_cd: string | null;
  result_msg: string | null;
  attempts: number;
  next_attempt_at: string | null;
  signed_at: string | null;
  /** A refund: RRA's number for the sale receipt it refunds. */
  refunds_rcpt_no: number | null;
}

export type ReceiptFilter = 'signed' | 'waiting' | 'failed' | 'refund';

export interface SaleReceiptPage {
  data: SaleReceipt[];
  page: number;
  limit: number;
  total: number;
  counts: { all: number; signed: number; waiting: number; failed: number; refunds: number; cancelled: number };
}

/** A station's connection to RRA's EBM. The key RRA issued is never sent to the browser. */
export interface EbmDevice {
  id: string;
  station_id: string;
  environment: 'sandbox' | 'production';
  tin: string;
  bhf_id: string;
  dvc_srl_no: string;
  status: DeviceStatus;
  taxpr_nm: string | null;
  bhf_nm: string | null;
  dvc_id: string | null;
  sdc_id: string | null;
  mrc_no: string | null;
  last_invc_no: number;
  activated_at: string | null;
  last_error: string | null;
  updated_at: string;
}

export interface DeviceItem {
  product_type: string;
  item_nm: string;
  item_cd: string;
  item_cls_cd: string;
  qty_unit_cd: string;
  tax_type: TaxType;
  tax_rate: number;
  registered_tax_type: TaxType | null;
  registered_at: string | null;
  status: 'registered' | 'not_registered' | 'tax_changed';
}

export type ReceiptLine =
  | { kind: 'text'; text: string; align: 'left' | 'center'; bold?: boolean; big?: boolean }
  | { kind: 'row'; left: string; right: string; bold?: boolean }
  | { kind: 'rule' }
  | { kind: 'qr' };

/** A signed receipt laid out by the API as RRA's specification requires. */
export interface PrintedReceipt {
  label: 'NS' | 'NR' | 'CS' | 'CR';
  copy: boolean;
  lines: ReceiptLine[];
  qr: { text: string; size: number; path: string };
  official: boolean;
}

export interface EbmReceipt {
  id: string;
  rcpt_ty_cd: 'S' | 'R';
  sales_ty_cd?: 'N' | 'C';
  issued_at?: string | null;
  status: ReceiptStatus;
  cur_rcpt_no: number | null;
  tot_rcpt_no: number | null;
  sdc_date_time?: string | null;
  signed_at?: string | null;
  result_cd?: string | null;
  result_msg?: string | null;
  attempts?: number;
  next_attempt_at?: string | null;
  printed?: PrintedReceipt;
}

/** A sale's receipts (GET /ebm/sales/:id). */
export interface SaleReceipts {
  transaction_id: string;
  device: { environment: 'sandbox' | 'production'; sdc_id: string | null; mrc_no: string | null } | null;
  receipts: EbmReceipt[];
  deliveries: Array<{ id: string; receipt_id: string; channel: 'email' | 'whatsapp'; recipient: string; status: string; created_at: string }>;
}

export interface SendResult {
  channel: 'email' | 'whatsapp';
  copy: boolean;
  number: string;
  sent_to: string;
  link: string;
  whatsapp_url: string | null;
}

export interface ProductTaxType {
  product_type: string;
  tax_type: TaxType;
  tax_rate: number;
  updated_at: string | null;
}

/* ------------------------------------------------------------------ calls */

type Scope = { station_id?: string; company_id?: string };

export const getVatSummary = (params: Scope & { from: string; to: string }) =>
  api.get('/vat/summary', { params }).then((r) => r.data as VatSummary);

export const getVatReport = (params: Scope & { month: string }) =>
  api.get('/vat/report', { params }).then((r) => r.data as VatReport);

export const getSaleReceiptPage = (params: {
  station_id: string;
  from: string;
  to: string;
  status?: ReceiptFilter;
  page?: number;
  limit?: number;
}) => api.get('/ebm/sales', { params }).then((r) => r.data as SaleReceiptPage);

/** Every receipt of a period, a page of 100 at a time, for an export. */
export async function getAllSaleReceipts(params: { station_id: string; from: string; to: string; status?: ReceiptFilter }) {
  const rows: SaleReceipt[] = [];
  for (let page = 1; page <= 50; page++) {
    const res = await getSaleReceiptPage({ ...params, page, limit: 100 });
    rows.push(...res.data);
    if (rows.length >= res.total || res.data.length === 0) break;
  }
  return rows;
}

export const getDevices = () => api.get('/ebm/devices').then((r) => (Array.isArray(r.data) ? r.data : []) as EbmDevice[]);

export const getDeviceItems = (stationId: string) =>
  api.get(`/ebm/devices/${stationId}/items`).then((r) => (Array.isArray(r.data) ? r.data : []) as DeviceItem[]);

/** When RRA last signed a receipt for the station, if it ever has. */
export const getLastSigned = (stationId: string) =>
  api
    .get('/ebm/receipts', { params: { station_id: stationId, status: 'signed', limit: 1 } })
    .then((r) => ((r.data as { data?: Array<{ signed_at?: string | null }> }).data?.[0]?.signed_at ?? null) as string | null);

export const getSaleReceipts = (transactionId: string) =>
  api.get(`/ebm/sales/${transactionId}`).then((r) => r.data as SaleReceipts);

export const retryReceipt = (id: string) => api.post(`/ebm/receipts/${id}/retry`).then((r) => r.data as { status: ReceiptStatus });

export const sendReceipt = (id: string, channel: 'email' | 'whatsapp', to: string) =>
  api.post(`/ebm/receipts/${id}/send`, { channel, to: to.trim() }).then((r) => r.data as SendResult);

/** The original the first time, a copy RRA signs after: a link to its PDF. */
export const printReceipt = (id: string) =>
  api.post(`/ebm/receipts/${id}/print`).then((r) => r.data as { copy: boolean; number: string; link: string });

export const setupDevice = (
  stationId: string,
  body: { environment: 'sandbox' | 'production'; tin: string; bhf_id: string; dvc_srl_no: string },
) => api.put(`/ebm/devices/${stationId}`, body).then((r) => r.data as EbmDevice);

export const setDeviceStatus = (stationId: string, status: 'active' | 'paused') =>
  api.patch(`/ebm/devices/${stationId}`, { status }).then((r) => r.data as EbmDevice);

export const getTaxTypes = () =>
  api.get('/tax-types').then((r) => (Array.isArray(r.data) ? r.data : []) as ProductTaxType[]);

export const setTaxType = (product: string, taxType: TaxType) =>
  api.patch(`/tax-types/${product}`, { tax_type: taxType }).then((r) => r.data as ProductTaxType);

/* ---------------------------------------------------------------- helpers */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_MS = 86_400_000;

/** YYYY-MM of the Kigali month containing `at`. */
export const monthOf = (at: number) => new Date(at + KIGALI_OFFSET_MS).toISOString().slice(0, 7);

/** "November 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** The month's first and last instant in Kigali, as API timestamps. */
export function monthWindow(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  return {
    from: new Date(Date.UTC(y, m - 1, 1) - KIGALI_OFFSET_MS).toISOString(),
    to: new Date(Date.UTC(y, m, 1) - KIGALI_OFFSET_MS - 1).toISOString(),
  };
}

/** The months to choose from, this one first. */
export function recentMonths(now: number, count = 12): string[] {
  const [y, m] = monthOf(now).split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

/** The days of a month so far: 30 for a past November, 24 on 24 November. */
export function daysSoFar(month: string, now: number): number {
  const { from, to } = monthWindow(month);
  const end = Math.min(Date.parse(to), now);
  if (end < Date.parse(from)) return 0;
  return Math.floor((end - Date.parse(from)) / DAY_MS) + 1;
}

/** "1 to 24 November 2026", or "1 November 2026" on its first day. */
export function periodText(month: string, now: number): string {
  const days = Math.max(1, daysSoFar(month, now));
  const [y, m] = month.split('-').map(Number);
  return days === 1 ? `1 ${MONTHS[m - 1]} ${y}` : `1 to ${days} ${MONTHS[m - 1]} ${y}`;
}

/** 'B · 18%', 'A · exempt', or 'C' and 'D', which RRA lists without a rate. */
export function taxTypeLabel(type: string, rate?: number | null): string {
  if (type === 'A') return 'A · exempt';
  if (rate && rate > 0) return `${type} · ${Number(rate)}%`;
  return type;
}

/** The design's order: the standard rate first, then exempt, then C and D. */
export const TAX_TYPE_ORDER: TaxType[] = ['B', 'A', 'C', 'D'];

/** 1,234,567, whole francs. */
export const whole = (n: number) => Math.round(n).toLocaleString('en-US');
/** 8,963.39, with cents, as VAT is recorded. */
export const cents = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "1398/1415 NS": RRA's receipt number with its label, or null before RRA signs. */
export function receiptNumber(r: Pick<SaleReceipt, 'cur_rcpt_no' | 'tot_rcpt_no' | 'rcpt_ty_cd' | 'status'>): string | null {
  if (r.status !== 'signed' || r.cur_rcpt_no == null) return null;
  return `${r.cur_rcpt_no}/${r.tot_rcpt_no ?? ''} N${r.rcpt_ty_cd === 'R' ? 'R' : 'S'}`;
}

export interface ReceiptState {
  key: 'signed' | 'waiting' | 'failed' | 'refund' | 'cancelled';
  label: string;
  tone: StatusTone;
}

/** How a receipt reads in the list: Signed, Waiting, Failed 882, Refund. */
export function receiptState(r: Pick<SaleReceipt, 'rcpt_ty_cd' | 'status' | 'result_cd'>): ReceiptState {
  if (r.status === 'cancelled') return { key: 'cancelled', label: 'Cancelled', tone: 'neutral' };
  if (r.status === 'failed') return { key: 'failed', label: r.result_cd ? `Failed ${r.result_cd}` : 'Failed', tone: 'danger' };
  if (r.status === 'pending' || r.status === 'sending') {
    return { key: 'waiting', label: r.rcpt_ty_cd === 'R' ? 'Refund waiting' : 'Waiting', tone: 'warning' };
  }
  if (r.rcpt_ty_cd === 'R') return { key: 'refund', label: 'Refund', tone: 'neutral' };
  return { key: 'signed', label: 'Signed', tone: 'success' };
}

/** RRA's answer in words, with its code: "RRA could not be reached (894)". */
export function rraReason(r: Pick<SaleReceipt, 'result_cd' | 'result_msg'>): string {
  const code = r.result_cd;
  const message = (r.result_msg ?? '').replace(/\s*\(code \d+\)\s*$/, '').trim();
  if (code === '894') return `RRA could not be reached (894)`;
  if (!message) return code ? `RRA refused it (${code})` : 'RRA has not answered yet';
  const said = /^(rra|could not|the |sending|waiting)/i.test(message) ? message : `RRA said: ${message.charAt(0).toLowerCase()}${message.slice(1)}`;
  return code ? `${said} (${code})` : said;
}

const PAY: Record<string, string> = { CASH: 'Cash', MOMO: 'MoMo', CARD: 'Card', CHEQUE: 'Cheque', ACCOUNT: 'Balance', VOUCHER: 'Voucher', INVOICE: 'On account' };

/** "MoMo", or "Balance + Cash" for a sale paid two ways. */
export function payLabel(method: string | null, other?: string | null): string {
  const main = PAY[method ?? ''] ?? method ?? '';
  return other ? `${main} + ${PAY[other] ?? other}` : main;
}

/** The customer column: "Kivu Logistics · card", "Refund of 1395 · undone", or null. */
export function customerText(r: SaleReceipt): string | null {
  if (r.rcpt_ty_cd === 'R') return r.refunds_rcpt_no ? `Refund of ${r.refunds_rcpt_no} · undone` : 'Refund · undone';
  const means = r.card_number != null ? 'card' : r.voucher_code ? 'voucher' : null;
  if (r.customer_name) return means ? `${r.customer_name} · ${means}` : r.customer_name;
  return means === 'voucher' ? `Voucher ${r.voucher_code}` : null;
}

/** Signed when RRA answered with its signature; the rest of the device states. */
export function deviceLabel(d: Pick<EbmDevice, 'status' | 'environment'> | null | undefined): { label: string; tone: StatusTone } {
  if (!d) return { label: 'Not connected', tone: 'neutral' };
  const env = d.environment === 'production' ? 'production' : 'sandbox';
  if (d.status === 'active') return { label: `Connected · ${env}`, tone: 'success' };
  if (d.status === 'paused') return { label: `Paused · ${env}`, tone: 'warning' };
  return { label: 'Not accepted by RRA yet', tone: 'warning' };
}

/** EBM status of a station in the monthly report: "3 to sign", "All signed", "Not connected". */
export function stationEbm(s: Pick<StationVat, 'ebm' | 'unsigned'>): { label: string; tone: StatusTone } {
  if (s.ebm.status === 'none') return { label: 'Not connected', tone: 'neutral' };
  if (s.unsigned > 0) return { label: `${whole(s.unsigned)} to sign`, tone: 'warning' };
  if (s.ebm.status === 'paused') return { label: 'Paused', tone: 'warning' };
  if (s.ebm.status === 'new') return { label: 'Not accepted yet', tone: 'warning' };
  return { label: 'All signed', tone: 'success' };
}

/** Why a sale is not signed yet, for the report's last table. */
export function unsignedWhy(r: Pick<SaleReceipt, 'status' | 'result_cd' | 'result_msg' | 'rcpt_ty_cd'>): string {
  const what = r.rcpt_ty_cd === 'R' ? 'Refund: ' : '';
  if (r.status === 'failed') return `${what}${rraReason(r)}`;
  if (r.result_cd) return `${what}${rraReason(r)}; Relai is still sending it`;
  return `${what}Waiting to go to RRA`;
}

/**
 * How a product stands with RRA. Charging is registered in KWT, the nearest
 * unit on RRA's list (it has no kWh), which is still to be confirmed with RRA.
 */
export function itemState(i: Pick<DeviceItem, 'status' | 'qty_unit_cd'>): { label: string; tone: StatusTone } {
  if (i.status === 'tax_changed') return { label: 'Registers again with its next sale', tone: 'warning' };
  if (i.status === 'not_registered') return { label: 'Registers with its first sale', tone: 'neutral' };
  if (i.qty_unit_cd === 'KWT') return { label: 'kWh unit to confirm with RRA', tone: 'warning' };
  return { label: 'Registered', tone: 'success' };
}

/** A failed or waiting receipt's place in the banner: "Charger 1 · 09:02 · RRA said … (882)". */
export function pointName(r: Pick<SaleReceipt, 'pump_number' | 'product_type' | 'charger_name' | 'connector_id'>): string {
  if (r.pump_number == null) return '—';
  return pointLabel(r.pump_number, r.product_type, { chargerName: r.charger_name, connectorId: r.connector_id });
}

/** The Kigali day of an instant, as YYYY-MM-DD. */
export const kigaliDay = (at: number) => new Date(at + KIGALI_OFFSET_MS).toISOString().slice(0, 10);
