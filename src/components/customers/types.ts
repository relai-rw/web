import api from '@/lib/api';

export interface Discount {
  product_type: string;
  amount_per_unit: number;
}

/**
 * A prepaid customer's state is about the balance (low_balance, empty); an
 * invoice customer's is about what they owe (overdue, credit_full).
 */
export type CustomerState = 'active' | 'low_balance' | 'empty' | 'suspended' | 'overdue' | 'credit_full';

/**
 * How a customer pays. prepaid: a balance topped up in advance (sales paid
 * ACCOUNT). invoice: sales go on account (INVOICE) and are invoiced weekly or
 * monthly.
 */
export type Billing = 'prepaid' | 'invoice';
export type BillingPeriod = 'weekly' | 'monthly';

/** The billing terms, on list rows, the customer, and POST/PATCH bodies (company admins only). */
export interface BillingTerms {
  billing: Billing;
  /** RWF; null is no limit. */
  credit_limit: number | null;
  billing_period: BillingPeriod | null;
  /** Days after an invoice is issued that it falls due, 0 to 120. */
  payment_terms_days: number | null;
  /** Refuse sales on account while an issued invoice is past due. */
  stop_when_overdue: boolean;
}

/** GET /customers: one row. */
export interface CustomerRow extends Partial<BillingTerms> {
  id: string;
  kind: 'company' | 'person';
  name: string;
  contact_name: string | null;
  phone: string | null;
  balance: number;
  low_balance_alert: number | null;
  status: 'active' | 'suspended';
  state: CustomerState;
  cards: number;
  active_cards: number;
  discounts: Discount[];
  month_sales: number;
  month_discount: number;
  month_quantity: number;
  last_used_at: string | null;
  /** RWF owed on account: not yet invoiced plus unpaid on invoices. 0 for prepaid. */
  owed?: number;
}

export interface CustomerTotals {
  balances: number;
  active_cards: number;
  customers: number;
  month_sales: number;
  month_discount: number;
  month_quantity: number;
}

export interface Card {
  id: string;
  code: string;
  number: number;
  label: string;
  holder_name: string | null;
  vehicle_plate: string | null;
  daily_limit: number | null;
  monthly_limit: number | null;
  used_today: number;
  used_month: number;
  last_used_at: string | null;
  status: 'active' | 'deactivated';
  deactivated_at: string | null;
  deactivated_reason: string | null;
  created_at: string;
}

/** What an invoice customer owes now; null on a prepaid customer. */
export interface CustomerAccount {
  /** Sales on account not on an invoice yet. */
  unbilled: number;
  /** Left to pay on issued invoices. */
  invoiced_unpaid: number;
  /** unbilled + invoiced_unpaid */
  owed: number;
  /** The part of invoiced_unpaid past its due date. */
  overdue: number;
  /** The earliest due date among unpaid invoices, YYYY-MM-DD. */
  oldest_due: string | null;
  /** Null when there is no credit limit. */
  credit_left: number | null;
  /** Why sales on account are refused right now, if they are. */
  blocked: null | 'credit_limit' | 'overdue';
}

/** GET /customers/:id */
export interface Customer extends Partial<BillingTerms> {
  id: string;
  company_id: string;
  kind: 'company' | 'person';
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  tin: string | null;
  balance: number;
  low_balance_alert: number | null;
  status: 'active' | 'suspended';
  created_at: string;
  discounts: Discount[];
  cards: Card[];
  month: { sales: number; discount: number; quantity: number; stations: number };
  account?: CustomerAccount | null;
}

export interface StatementEntry {
  id: string;
  kind: 'topup' | 'sale' | 'refund' | 'adjustment';
  at: string;
  amount: number;
  balance_after: number;
  method: 'bank' | 'momo' | 'cash' | null;
  reference: string | null;
  note: string | null;
  received_on: string | null;
  sale: {
    id: string;
    station: string | null;
    pump_number: number | null;
    /** "Pump 1", "Charger 4", or "Charger 8 · connector 2"; absent on older responses. */
    pump_label?: string | null;
    product_type: string;
    unit: string;
    quantity: number;
    discount_amount: number;
    total_amount: number;
    vehicle_plate: string | null;
    attendant: string | null;
    card: string | null;
    at: string;
  } | null;
}

export interface Statement {
  customer: { id: string; name: string };
  from: string;
  to: string;
  opening_balance: number;
  closing_balance: number;
  entries: StatementEntry[];
}

export interface CustomerInput {
  kind?: 'company' | 'person';
  name: string;
  contact_name?: string | null;
  phone?: string | null;
  email?: string | null;
  tin?: string | null;
  low_balance_alert?: number | null;
  discounts?: Discount[];
  status?: 'active' | 'suspended';
  billing?: Billing;
  credit_limit?: number | null;
  billing_period?: BillingPeriod | null;
  payment_terms_days?: number | null;
  stop_when_overdue?: boolean;
}

export interface CardInput {
  holder_name?: string | null;
  vehicle_plate?: string | null;
  daily_limit?: number | null;
  monthly_limit?: number | null;
  status?: 'active' | 'deactivated';
  reason?: string;
}

export const listCustomers = (params: { search?: string; status?: string } = {}) =>
  api.get('/customers', { params }).then((r) => r.data as { data: CustomerRow[]; totals: CustomerTotals });

export const getCustomer = (id: string) => api.get(`/customers/${id}`).then((r) => r.data as Customer);

export const createCustomer = (body: CustomerInput) => api.post('/customers', body).then((r) => r.data as Customer);

export const updateCustomer = (id: string, body: Partial<CustomerInput>) =>
  api.patch(`/customers/${id}`, body).then((r) => r.data as Customer);

export const recordTopUp = (
  id: string,
  body: { amount: number; method: 'bank' | 'momo' | 'cash'; reference?: string | null; received_on: string; note?: string | null },
) => api.post(`/customers/${id}/topups`, body).then((r) => r.data as { balance_after: number });

export const recordAdjustment = (id: string, body: { amount: number; note: string }) =>
  api.post(`/customers/${id}/adjustments`, body).then((r) => r.data as { balance_after: number });

export const getStatement = (id: string, params: { from?: string; to?: string } = {}) =>
  api.get(`/customers/${id}/statement`, { params }).then((r) => r.data as Statement);

export const createCard = (customerId: string, body: CardInput) =>
  api.post(`/customers/${customerId}/cards`, body).then((r) => r.data as Card);

export const updateCard = (customerId: string, cardId: string, body: CardInput) =>
  api.patch(`/customers/${customerId}/cards/${cardId}`, body).then((r) => r.data as Card);

/** "20 RWF/L · gas, diesel": a customer's discount in a few words. */
export function discountWords(discounts: Discount[]): string {
  if (!discounts.length) return 'No discount';
  const short: Record<string, string> = { GASOLINE: 'gas', DIESEL: 'diesel', EV_AC: 'EV AC', EV_DC_FAST: 'EV DC', EV_DC_ULTRA: 'EV ultra' };
  const amounts = [...new Set(discounts.map((d) => d.amount_per_unit))];
  const unit = discounts.every((d) => d.product_type.startsWith('EV')) ? 'RWF/kWh' : 'RWF/L';
  if (amounts.length === 1) return `${amounts[0]} ${unit} · ${discounts.map((d) => short[d.product_type] ?? d.product_type).join(', ')}`;
  return discounts.map((d) => `${short[d.product_type] ?? d.product_type} ${d.amount_per_unit}`).join(' · ');
}

/** GET /codes/:code, as much of it as a search needs: whose card, or which batch's voucher. */
export type CodeMatch =
  | { kind: 'card'; customer: { id: string; name: string } | null }
  | { kind: 'voucher'; voucher: { code: string; batch_name: string | null } };

/**
 * A search term as a card or voucher code in its stored form ("MP3U-6CEY"), or
 * null when it cannot be one: eight letters and digits, dash and case optional.
 */
export function codeFromSearch(term: string): string | null {
  const flat = term.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return flat.length === 8 ? `${flat.slice(0, 4)}-${flat.slice(4)}` : null;
}

/**
 * Whose card or which voucher a code is. Null when it is no code of this
 * company, or the lookup fails: for a search, either way nothing matches.
 */
export const lookupCode = (code: string): Promise<CodeMatch | null> =>
  api
    .get(`/codes/${encodeURIComponent(code)}`)
    .then((r) => r.data as CodeMatch)
    .catch(() => null);

/**
 * "20 RWF/L off gasoline and diesel": a customer's discount as a phrase, the
 * products with the same discount grouped.
 */
export function discountPhrase(discounts: Discount[], name: (product: string) => string): string {
  if (!discounts.length) return 'no discount';
  const groups = new Map<string, string[]>();
  for (const d of discounts) {
    const key = `${d.amount_per_unit} ${d.product_type.startsWith('EV') ? 'RWF/kWh' : 'RWF/L'}`;
    groups.set(key, [...(groups.get(key) ?? []), name(d.product_type).toLowerCase()]);
  }
  const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
  return [...groups].map(([amount, products]) => `${amount} off ${list(products)}`).join(', ');
}
