import type { Billing, BillingPeriod, BillingTerms, CustomerAccount, CustomerInput } from './types';

/**
 * How a customer pays, in words, and the billing form's checks. A customer the
 * API sends without `billing` (an older response) is prepaid, as every
 * customer was before invoices.
 */

const rwf = (n: number) => `RWF ${Math.round(n).toLocaleString('en-US')}`;

export const billingOf = (c: { billing?: Billing | null } | null | undefined): Billing =>
  c?.billing === 'invoice' ? 'invoice' : 'prepaid';

export const PERIOD: Record<BillingPeriod, { label: string; every: string }> = {
  weekly: { label: 'Weekly', every: 'week' },
  monthly: { label: 'Monthly', every: 'month' },
};

/** The list's tag: "Prepaid", "Invoice · monthly". */
export function billingTag(c: { billing?: Billing | null; billing_period?: BillingPeriod | null }): string {
  if (billingOf(c) === 'prepaid') return 'Prepaid';
  return c.billing_period ? `Invoice · ${PERIOD[c.billing_period].label.toLowerCase()}` : 'Invoice';
}

/** "30 days", "1 day", "Due when issued". */
export function termsWords(days: number | null | undefined): string {
  if (days === null || days === undefined) return 'Not set';
  if (days === 0) return 'Due when issued';
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** "RWF 2,000,000", or "No limit". */
export const creditWords = (limit: number | null | undefined) => (limit === null || limit === undefined ? 'No limit' : rwf(limit));

/** "3 Nov 2026" for a Kigali calendar day. */
export const dayWords = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * Why sales on account are refused right now, for the banner at the top of the
 * customer's page; null when they are not. The card itself keeps working.
 */
export function blockedMessage(
  account: CustomerAccount | null | undefined,
  creditLimit: number | null | undefined,
): { title: string; body: string } | null {
  if (!account?.blocked) return null;
  const still = 'Their cards still work with cash, card, MoMo or cheque, and keep their discount.';
  if (account.blocked === 'credit_limit') {
    const against = creditLimit !== null && creditLimit !== undefined ? ` against a limit of ${rwf(creditLimit)}` : '';
    return {
      title: 'Sales on account are stopped: the credit limit is reached',
      body: `They owe ${rwf(account.owed)}${against}. Record a payment on an invoice, or raise the limit. ${still}`,
    };
  }
  const since = account.oldest_due ? `, due ${dayWords(account.oldest_due)}` : '';
  return {
    title: 'Sales on account are stopped: an invoice is overdue',
    body: `${rwf(account.overdue)} is past due${since}. Record the payment to allow sales on account again. ${still}`,
  };
}

/* ---------------------------------------------------------------- Form */

/** Quick picks for the payment terms, in days. */
export const TERM_PICKS = [7, 15, 30] as const;
export const TERMS_MAX = 120;

export interface BillingDraft {
  billing: Billing;
  period: BillingPeriod;
  /** Days, as typed. */
  terms: string;
  /** RWF, as typed; empty is no limit. */
  limit: string;
  stopWhenOverdue: boolean;
}

export type BillingProblems = Partial<Record<'terms' | 'limit', string>>;

/** The form's starting values: the customer's terms, or monthly, 30 days, no limit, stopping when overdue. */
export function billingDraftOf(c?: Partial<BillingTerms> | null): BillingDraft {
  return {
    billing: billingOf(c),
    period: c?.billing_period ?? 'monthly',
    terms: c?.payment_terms_days !== null && c?.payment_terms_days !== undefined ? String(c.payment_terms_days) : '30',
    limit: c?.credit_limit !== null && c?.credit_limit !== undefined ? c.credit_limit.toLocaleString('en-US') : '',
    stopWhenOverdue: c?.stop_when_overdue ?? true,
  };
}

/** Whole numbers as typed, "2,000,000": empty is null; anything else that is not one is NaN. */
function wholeNumber(raw: string): number | null {
  const s = raw.replace(/[,\s]/g, '');
  if (!s) return null;
  return /^\d+$/.test(s) ? Number(s) : NaN;
}

/**
 * The billing form's checks, as the API makes them, and the body to send when
 * there are none. Prepaid sends the choice alone; the API keeps or clears the
 * invoice terms.
 */
export function checkBilling(d: BillingDraft): {
  problems: BillingProblems;
  body: Pick<CustomerInput, 'billing' | 'billing_period' | 'payment_terms_days' | 'credit_limit' | 'stop_when_overdue'> | null;
} {
  if (d.billing === 'prepaid') return { problems: {}, body: { billing: 'prepaid' } };
  const problems: BillingProblems = {};
  const terms = wholeNumber(d.terms);
  if (terms === null) problems.terms = 'Enter how many days they have to pay, from 0 to 120.';
  else if (Number.isNaN(terms)) problems.terms = 'Enter whole days, such as 30.';
  else if (terms > TERMS_MAX) problems.terms = 'Payment terms can be at most 120 days.';
  const limit = wholeNumber(d.limit);
  if (limit !== null && Number.isNaN(limit)) problems.limit = 'Enter the limit in whole RWF, such as 2,000,000.';
  else if (limit === 0) problems.limit = 'Enter a limit above 0, or leave it empty for no limit.';
  if (Object.keys(problems).length) return { problems, body: null };
  return {
    problems,
    body: {
      billing: 'invoice',
      billing_period: d.period,
      payment_terms_days: terms as number,
      credit_limit: limit,
      stop_when_overdue: d.stopWhenOverdue,
    },
  };
}
