import api from '@/lib/api';
import type { Paged } from '@/components/admin/data';
import { ymd } from '@/lib/kigali';

/**
 * Invoices for customers who pay on account: drafts the server makes at the
 * end of each week or month, which a company admin checks and issues, and the
 * payments recorded against them. Station managers read; company admins act.
 */

export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'void';
/** The list's filter. open is draft and issued; overdue is issued and past due. */
export type InvoiceFilter = 'open' | 'draft' | 'issued' | 'overdue' | 'paid' | 'void' | 'all';
export type PaymentMethod = 'bank' | 'momo' | 'cash' | 'cheque';

/** GET /invoices, one row. Money in whole RWF; days as YYYY-MM-DD in Kigali. */
export interface InvoiceRow {
  id: string;
  /** "INV-00012" */
  number: string;
  customer: { id: string; name: string };
  period_start: string;
  period_end: string;
  status: InvoiceStatus;
  /** Issued, past its due date and not fully paid. */
  overdue: boolean;
  sales_count: number;
  total: number;
  /** VAT included in the total. */
  vat_amount: number;
  paid_amount: number;
  due_on: string | null;
  issued_at: string | null;
  emailed_at: string | null;
  emailed_to: string | null;
  created_at: string;
  /** Made by the server at the end of the period, not by a person. */
  auto: boolean;
}

export interface InvoiceLine {
  id: string;
  timestamp: string;
  station_name: string;
  /** "Pump 2", "Charger 5" */
  pump_label: string;
  product_type: string;
  quantity: number;
  unit: 'L' | 'KWH';
  unit_price: number;
  list_unit_price: number | null;
  discount_amount: number;
  total_amount: number;
  vat_amount: number;
  vehicle_plate: string | null;
  card_label: string | null;
  attendant_name: string | null;
}

export interface InvoicePayment {
  id: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  received_on: string;
  note: string | null;
  recorded_by_name: string | null;
  created_at: string;
  /** Set when a wrong payment was taken off; it no longer counts. */
  removed_at: string | null;
  remove_reason: string | null;
}

/** GET /invoices/:id */
export interface Invoice extends Omit<InvoiceRow, 'customer'> {
  customer: { id: string; name: string; kind: 'company' | 'person'; email: string | null; tin: string | null; phone: string | null };
  void_reason: string | null;
  voided_at: string | null;
  lines: InvoiceLine[];
  payments: InvoicePayment[];
}

export interface InvoiceTotals {
  /** Drafts waiting to be checked, a count. */
  drafts: number;
  /** RWF left to pay on issued invoices. */
  outstanding: number;
  /** RWF of that past due. */
  overdue: number;
  overdue_count: number;
}

export type InvoiceList = Paged<InvoiceRow> & { totals: InvoiceTotals };

/** What sending the PDF by email came to. */
export interface EmailResult {
  emailed: boolean;
  email_problem: string | null;
}

export interface PaymentInput {
  amount: number;
  method: PaymentMethod;
  reference?: string;
  received_on: string;
  note?: string;
}

/* ----------------------------------------------------------------- API */

export const listInvoices = (filter: {
  status?: InvoiceFilter;
  customerId?: string;
  companyId?: string;
  page: number;
  limit: number;
}) => {
  const params: Record<string, unknown> = { page: filter.page, limit: filter.limit };
  if (filter.status) params.status = filter.status;
  if (filter.customerId) params.customerId = filter.customerId;
  if (filter.companyId) params.companyId = filter.companyId;
  return api.get('/invoices', { params }).then((r) => r.data as InvoiceList);
};

export const getInvoice = (id: string) => api.get(`/invoices/${id}`).then((r) => r.data as Invoice);

/** A draft of every sale on account not yet invoiced, up to `through` (today by default). */
export const createInvoice = (customerId: string, through?: string) =>
  api.post('/invoices', through ? { customer_id: customerId, through } : { customer_id: customerId }).then((r) => r.data as InvoiceRow);

export const issueInvoice = (id: string, sendEmail: boolean) =>
  api.post(`/invoices/${id}/issue`, { send_email: sendEmail }).then((r) => r.data as InvoiceRow & EmailResult);

export const sendInvoice = (id: string) => api.post(`/invoices/${id}/send`).then((r) => r.data as EmailResult);

export const recordInvoicePayment = (id: string, body: PaymentInput) =>
  api.post(`/invoices/${id}/payments`, body).then((r) => r.data as InvoiceRow);

export const removeInvoicePayment = (paymentId: string, reason: string) =>
  api.post(`/invoices/payments/${paymentId}/remove`, { reason }).then((r) => r.data as InvoiceRow);

export const voidInvoice = (id: string, reason: string) =>
  api.post(`/invoices/${id}/void`, { reason }).then((r) => r.data as InvoiceRow);

/** Hands a downloaded file to the browser to save, as the exports do. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Downloads the invoice's PDF as "INV-00012.pdf". */
export const downloadInvoicePdf = (id: string, number: string) =>
  api
    .get(`/invoices/${id}/pdf`, { responseType: 'blob' })
    .then((r) => saveBlob(r.data instanceof Blob ? r.data : new Blob([r.data], { type: 'application/pdf' }), `${number}.pdf`));

/* ------------------------------------------------------------- Wording */

export const FILTERS: Array<{ value: InvoiceFilter; label: string }> = [
  { value: 'open', label: 'Open' },
  { value: 'draft', label: 'Drafts' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid' },
  { value: 'void', label: 'Void' },
  { value: 'all', label: 'All' },
];

export const isInvoiceFilter = (v: string | null | undefined): v is InvoiceFilter =>
  ['open', 'draft', 'issued', 'overdue', 'paid', 'void', 'all'].includes(v ?? '');

export const METHOD: Record<PaymentMethod, string> = {
  bank: 'Bank transfer',
  momo: 'MoMo',
  cash: 'Cash',
  cheque: 'Cheque',
};

/** The status word on screen: an issued invoice past due reads Overdue. */
export type InvoiceState = 'draft' | 'issued' | 'overdue' | 'paid' | 'void';
export const invoiceState = (inv: Pick<InvoiceRow, 'status' | 'overdue'>): InvoiceState =>
  inv.status === 'issued' && inv.overdue ? 'overdue' : inv.status;

/** RWF still to pay; nothing on a void invoice. */
export const leftToPay = (inv: Pick<InvoiceRow, 'status' | 'total' | 'paid_amount'>) =>
  inv.status === 'void' ? 0 : Math.max(0, inv.total - inv.paid_amount);

/** Payments that still count: those not removed. */
export const livePayments = (payments: InvoicePayment[]) => payments.filter((p) => !p.removed_at);

const at = (d: string) => new Date(`${d}T12:00:00Z`);
const fmt = (d: string, opts: Intl.DateTimeFormatOptions) => at(d).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });

/** "30 Nov 2026" for a calendar day. */
export const dayLabel = (d: string) => fmt(d, { day: 'numeric', month: 'short', year: 'numeric' });

/** "1 to 30 Nov 2026", "23 to 29 Nov 2026", "30 Nov to 6 Dec 2026", "29 Dec 2025 to 4 Jan 2026". */
export function periodLabel(start: string, end: string): string {
  if (start === end) return dayLabel(start);
  const [ys, ms] = [start.slice(0, 4), start.slice(5, 7)];
  const [ye, me] = [end.slice(0, 4), end.slice(5, 7)];
  if (ys !== ye) return `${dayLabel(start)} to ${dayLabel(end)}`;
  if (ms !== me) return `${fmt(start, { day: 'numeric', month: 'short' })} to ${dayLabel(end)}`;
  return `${fmt(start, { day: 'numeric' })} to ${dayLabel(end)}`;
}

/* ---------------------------------------------------------- Validation */

export const REFERENCE_MAX = 120;
export const NOTE_MAX = 500;
export const REASON_MIN = 3;
export const REASON_MAX = 300;

/** Today in Kigali, YYYY-MM-DD: the last day a payment can be dated. */
export const kigaliToday = (now = Date.now()) => ymd(now);

export interface PaymentDraft {
  /** RWF, as typed. */
  amount: string;
  method: PaymentMethod;
  reference: string;
  /** YYYY-MM-DD */
  received: string;
  note: string;
}

export type PaymentProblems = Partial<Record<'amount' | 'received', string>>;

const rwf = (n: number) => `RWF ${Math.round(n).toLocaleString('en-US')}`;

/** The payment form's checks, as the API makes them, and the body to send when there are none. */
export function checkPayment(
  d: PaymentDraft,
  left: number,
  today = kigaliToday(),
): { problems: PaymentProblems; body: PaymentInput | null } {
  const problems: PaymentProblems = {};
  const raw = d.amount.replace(/[,\s]/g, '');
  const amount = raw ? (/^\d+$/.test(raw) ? Number(raw) : NaN) : null;
  if (amount === null) problems.amount = 'Enter the amount received.';
  else if (Number.isNaN(amount)) problems.amount = 'Enter the amount in whole RWF, such as 250,000.';
  else if (amount <= 0) problems.amount = 'Enter an amount above 0.';
  else if (amount > left) problems.amount = `That is more than the ${rwf(left)} left to pay.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.received)) problems.received = 'Enter the day the money was received.';
  else if (d.received > today) problems.received = 'That day has not come yet. Enter the day it was received.';

  if (Object.keys(problems).length) return { problems, body: null };
  const body: PaymentInput = { amount: amount as number, method: d.method, received_on: d.received };
  if (d.reference.trim()) body.reference = d.reference.trim();
  if (d.note.trim()) body.note = d.note.trim();
  return { problems, body };
}

/** A reason to void an invoice or remove a payment, as the API takes it: 3 to 300 characters. */
export function checkReason(reason: string): string | undefined {
  const r = reason.trim();
  if (r.length < REASON_MIN) return 'Give a reason of at least 3 characters, so the next person knows why.';
  if (r.length > REASON_MAX) return 'Keep the reason to 300 characters.';
  return undefined;
}
