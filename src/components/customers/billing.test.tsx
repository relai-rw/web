import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Customer, CustomerAccount, CustomerRow } from './types';

const post = vi.fn();
const patch = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: (...a: unknown[]) => post(...a), patch: (...a: unknown[]) => patch(...a) },
}));

const { billingDraftOf, billingOf, billingTag, blockedMessage, checkBilling, creditWords, termsWords } = await import('./billing');
const { AccountBlockedBanner, BillingPanel, EditBillingPanel } = await import('./billing-panels');
const { AddCustomerDrawer, CustomersTable } = await import('./views');

beforeEach(() => {
  post.mockReset();
  patch.mockReset();
});

const account = (over: Partial<CustomerAccount> = {}): CustomerAccount => ({
  unbilled: 320000,
  invoiced_unpaid: 1250000,
  owed: 1570000,
  overdue: 0,
  oldest_due: '2026-12-31',
  credit_left: 430000,
  blocked: null,
  ...over,
});

const customer = (over: Partial<Customer> = {}): Customer => ({
  id: 'c1',
  company_id: 'co1',
  kind: 'company',
  name: 'Kivu Logistics Ltd',
  contact_name: 'Eric Habimana',
  phone: null,
  email: 'accounts@kivu.rw',
  tin: null,
  balance: 0,
  low_balance_alert: null,
  status: 'active',
  created_at: '2026-01-10T08:00:00Z',
  discounts: [],
  cards: [],
  month: { sales: 0, discount: 0, quantity: 0, stations: 0 },
  billing: 'invoice',
  billing_period: 'monthly',
  payment_terms_days: 30,
  credit_limit: 2000000,
  stop_when_overdue: true,
  account: account(),
  ...over,
});

const prepaid = (over: Partial<Customer> = {}) =>
  customer({ billing: 'prepaid', billing_period: null, payment_terms_days: null, credit_limit: null, account: null, balance: 412000, ...over });

describe('billing wording', () => {
  it('names how a customer pays', () => {
    expect(billingOf({})).toBe('prepaid');
    expect(billingOf({ billing: 'invoice' })).toBe('invoice');
    expect(billingTag({ billing: 'prepaid' })).toBe('Prepaid');
    expect(billingTag({ billing: 'invoice', billing_period: 'monthly' })).toBe('Invoice · monthly');
    expect(billingTag({ billing: 'invoice', billing_period: 'weekly' })).toBe('Invoice · weekly');
    expect(termsWords(30)).toBe('30 days');
    expect(termsWords(1)).toBe('1 day');
    expect(termsWords(0)).toBe('Due when issued');
    expect(creditWords(null)).toBe('No limit');
    expect(creditWords(2000000)).toBe('RWF 2,000,000');
  });

  it('says why sales on account are stopped, and nothing when they are not', () => {
    expect(blockedMessage(account(), 2000000)).toBeNull();
    expect(blockedMessage(null, null)).toBeNull();
    const limit = blockedMessage(account({ blocked: 'credit_limit', owed: 2000000, credit_left: 0 }), 2000000);
    expect(limit?.title).toBe('Sales on account are stopped: the credit limit is reached');
    expect(limit?.body).toMatch(/^They owe RWF 2,000,000 against a limit of RWF 2,000,000\. Record a payment on an invoice, or raise the limit\./);
    const overdue = blockedMessage(account({ blocked: 'overdue', overdue: 600000, oldest_due: '2026-11-15' }), null);
    expect(overdue?.title).toBe('Sales on account are stopped: an invoice is overdue');
    expect(overdue?.body).toMatch(/^RWF 600,000 is past due, due 15 Nov 2026\./);
    expect(overdue?.body).toContain('Their cards still work with cash, card, MoMo or cheque');
  });
});

describe('billing checks', () => {
  const draft = { billing: 'invoice' as const, period: 'weekly' as const, terms: '15', limit: '2,000,000', stopWhenOverdue: false };

  it('starts from the customer’s terms, or monthly, 30 days, no limit, stopping when overdue', () => {
    expect(billingDraftOf()).toEqual({ billing: 'prepaid', period: 'monthly', terms: '30', limit: '', stopWhenOverdue: true });
    expect(billingDraftOf(customer({ credit_limit: 2000000, payment_terms_days: 0, billing_period: 'weekly', stop_when_overdue: false }))).toEqual({
      billing: 'invoice',
      period: 'weekly',
      terms: '0',
      limit: '2,000,000',
      stopWhenOverdue: false,
    });
  });

  it('sends the five fields for invoice, and the choice alone for prepaid', () => {
    expect(checkBilling(draft).body).toEqual({
      billing: 'invoice',
      billing_period: 'weekly',
      payment_terms_days: 15,
      credit_limit: 2000000,
      stop_when_overdue: false,
    });
    expect(checkBilling({ ...draft, limit: '' }).body?.credit_limit).toBeNull();
    expect(checkBilling({ ...draft, terms: '0' }).body?.payment_terms_days).toBe(0);
    expect(checkBilling({ ...draft, billing: 'prepaid', terms: '' }).body).toEqual({ billing: 'prepaid' });
  });

  it('refuses terms and limits the API would refuse', () => {
    expect(checkBilling({ ...draft, terms: '' }).problems.terms).toMatch(/from 0 to 120/);
    expect(checkBilling({ ...draft, terms: '121' }).problems.terms).toBe('Payment terms can be at most 120 days.');
    expect(checkBilling({ ...draft, terms: '120' }).problems).toEqual({});
    expect(checkBilling({ ...draft, limit: '0' }).problems.limit).toMatch(/above 0, or leave it empty/);
    expect(checkBilling({ ...draft, limit: '1,000.50' }).problems.limit).toMatch(/whole RWF/);
    expect(checkBilling({ ...draft, limit: '0' }).body).toBeNull();
  });
});

describe('BillingPanel', () => {
  it('shows an invoice customer’s terms and what they owe', () => {
    render(<BillingPanel customer={customer({ account: account({ overdue: 600000, oldest_due: '2026-11-15' }) })} canManage onEdit={vi.fn()} />);
    const panel = screen.getByRole('region', { name: 'Billing' });
    const value = (term: string) => within(panel).getByText(term).closest('div')?.querySelector('dd')?.textContent;
    expect(value('How they pay')).toBe('Invoice · monthly');
    expect(value('Payment terms')).toBe('30 days');
    expect(value('Credit limit')).toBe('RWF 2,000,000');
    expect(value('When an invoice is overdue')).toBe('Sales on account stop');
    expect(value('Not yet invoiced')).toBe('RWF 320,000');
    expect(value('Unpaid on invoices')).toBe('RWF 1,250,000');
    expect(within(panel).getByText('RWF 600,000').className).toContain('text-danger');
    expect(within(panel).getByText('Due 15 Nov 2026')).toBeTruthy();
    expect(value('Owed in total')).toBe('RWF 1,570,000');
    expect(value('Credit left')).toBe('RWF 430,000');
    expect(within(panel).queryByText('Prepaid balance left')).toBeNull();
  });

  it('says No limit, and shows a balance left from when they paid in advance', () => {
    render(
      <BillingPanel
        customer={customer({ credit_limit: null, stop_when_overdue: false, balance: 15000, account: account({ credit_left: null }) })}
        canManage={false}
        onEdit={vi.fn()}
      />,
    );
    expect(screen.getAllByText('No limit')).toHaveLength(2);
    expect(screen.getByText('Sales on account continue')).toBeTruthy();
    expect(screen.getByText('Prepaid balance left')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit billing' })).toBeNull();
  });

  it('keeps it short for a prepaid customer, and opens the edit for an admin', async () => {
    const onEdit = vi.fn();
    render(<BillingPanel customer={prepaid()} canManage onEdit={onEdit} />);
    expect(screen.getByText('Prepaid balance')).toBeTruthy();
    expect(screen.queryByText('Owed now')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Edit billing' }));
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it('flags credit gone over the limit', () => {
    render(<BillingPanel customer={customer({ account: account({ credit_left: -45000 }) })} canManage onEdit={vi.fn()} />);
    expect(screen.getByText('Over by RWF 45,000').className).toContain('text-danger');
  });
});

describe('AccountBlockedBanner', () => {
  it('announces why sales on account are refused', () => {
    render(<AccountBlockedBanner customer={customer({ account: account({ blocked: 'overdue', overdue: 600000, oldest_due: '2026-11-15' }) })} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Sales on account are stopped: an invoice is overdue');
    expect(alert.textContent).toContain('RWF 600,000 is past due');
  });

  it('says nothing while sales on account are allowed', () => {
    const { container } = render(<AccountBlockedBanner customer={customer()} />);
    expect(container.textContent).toBe('');
  });
});

describe('EditBillingPanel', () => {
  it('switches a prepaid customer to invoice with the terms picked', async () => {
    patch.mockResolvedValueOnce({ data: customer() });
    const done = vi.fn();
    render(<EditBillingPanel customer={prepaid()} onClose={vi.fn()} onDone={done} />);
    expect(screen.getByRole('dialog', { name: 'Edit billing' })).toBeTruthy();
    expect(screen.queryByLabelText('Payment terms, days')).toBeNull();
    await userEvent.click(screen.getByText('Invoice'));
    await userEvent.click(screen.getByText('Weekly'));
    const terms = screen.getByLabelText('Payment terms, days') as HTMLInputElement;
    expect(terms.value).toBe('30');
    expect(screen.getByRole('button', { name: '30 days' }).getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: '15 days' }));
    expect(terms.value).toBe('15');
    expect(screen.getByRole('button', { name: '15 days' }).getAttribute('aria-pressed')).toBe('true');
    await userEvent.type(screen.getByLabelText('Credit limit, RWF · optional'), '2,000,000');
    const stop = screen.getByRole('switch', { name: 'Stop sales on account while an invoice is overdue' });
    expect(stop.getAttribute('aria-checked')).toBe('true');
    await userEvent.click(stop);
    await userEvent.click(screen.getByRole('button', { name: 'Save billing' }));
    expect(patch).toHaveBeenCalledWith('/customers/c1', {
      billing: 'invoice',
      billing_period: 'weekly',
      payment_terms_days: 15,
      credit_limit: 2000000,
      stop_when_overdue: false,
    });
    expect(done).toHaveBeenCalled();
  });

  it('says what is wrong before saving', async () => {
    render(<EditBillingPanel customer={customer()} onClose={vi.fn()} onDone={vi.fn()} />);
    const terms = screen.getByLabelText('Payment terms, days');
    await userEvent.clear(terms);
    await userEvent.type(terms, '150');
    const limit = screen.getByLabelText('Credit limit, RWF · optional');
    await userEvent.clear(limit);
    await userEvent.type(limit, '0');
    await userEvent.click(screen.getByRole('button', { name: 'Save billing' }));
    expect(screen.getByText('Payment terms can be at most 120 days.')).toBeTruthy();
    expect(screen.getByText('Enter a limit above 0, or leave it empty for no limit.')).toBeTruthy();
    expect(terms.getAttribute('aria-invalid')).toBe('true');
    expect(patch).not.toHaveBeenCalled();
  });

  it('warns about sales not invoiced yet, and shows the API’s refusal to switch to prepaid', async () => {
    patch.mockRejectedValueOnce(new Error('Invoice the sales on account first, then switch to prepaid.'));
    const done = vi.fn();
    render(<EditBillingPanel customer={customer()} onClose={vi.fn()} onDone={done} />);
    await userEvent.click(screen.getByText('Prepaid'));
    expect(screen.getByText('RWF 320,000 of sales on account are not invoiced yet')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save billing' }));
    expect(patch).toHaveBeenCalledWith('/customers/c1', { billing: 'prepaid' });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Invoice the sales on account first, then switch to prepaid.')).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
  });
});

describe('Customers list billing', () => {
  const row = (over: Partial<CustomerRow> = {}): CustomerRow => ({
    id: 'c1', kind: 'company', name: 'Kivu Logistics Ltd', contact_name: null, phone: null, balance: 412000, low_balance_alert: null,
    status: 'active', state: 'active', cards: 2, active_cards: 2, discounts: [], month_sales: 0, month_discount: 0, month_quantity: 0,
    last_used_at: null, billing: 'prepaid', owed: 0, ...over,
  });

  it('tags how each customer pays, and shows what invoice customers owe with their state', () => {
    render(
      <CustomersTable
        now={Date.parse('2026-12-05T10:00:00Z')}
        onOpen={vi.fn()}
        rows={[
          row(),
          row({ id: 'c2', name: 'Akagera Tours', billing: 'invoice', billing_period: 'monthly', balance: 0, owed: 1570000, state: 'overdue' }),
          row({ id: 'c3', name: 'Volcano Express', billing: 'invoice', billing_period: 'weekly', balance: 0, owed: 2000000, state: 'credit_full' }),
        ]}
      />,
    );
    const [, pre, overdue, full] = screen.getAllByRole('row');
    expect(screen.getByRole('columnheader', { name: 'Balance or owed' })).toBeTruthy();
    expect(within(pre).getByText('Prepaid')).toBeTruthy();
    expect(pre.textContent).toContain('412,000');
    expect(within(overdue).getByText('Invoice · monthly')).toBeTruthy();
    expect(within(overdue).getByText('1,570,000').className).toContain('text-danger');
    expect(within(overdue).getByText('owed')).toBeTruthy();
    expect(within(overdue).getByText('Overdue')).toBeTruthy();
    expect(within(full).getByText('Invoice · weekly')).toBeTruthy();
    expect(within(full).getByText('2,000,000').className).toContain('text-warning');
    expect(within(full).getByText('Credit limit reached')).toBeTruthy();
  });
});

describe('AddCustomerDrawer billing', () => {
  it('adds a customer who pays on invoice, without the balance alert', async () => {
    post.mockResolvedValueOnce({ data: customer() });
    const done = vi.fn();
    render(<AddCustomerDrawer open onClose={vi.fn()} onDone={done} companyName="City Gas" />);
    await userEvent.type(screen.getByLabelText('Name'), 'Kivu Logistics Ltd');
    await userEvent.click(screen.getByText('Invoice'));
    const panel = screen.getByRole('dialog', { name: 'Add customer' });
    expect(document.getElementById(panel.getAttribute('aria-describedby')!)?.textContent).toBe(
      'A company, institution or person. Their cards’ sales go on account, on one invoice.',
    );
    expect(screen.queryByLabelText('Alert managers below, RWF · optional')).toBeNull();
    expect(screen.getByText('Invoiced monthly')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '7 days' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add customer' }));
    expect(post).toHaveBeenCalledWith(
      '/customers',
      expect.objectContaining({
        name: 'Kivu Logistics Ltd',
        low_balance_alert: null,
        billing: 'invoice',
        billing_period: 'monthly',
        payment_terms_days: 7,
        credit_limit: null,
        stop_when_overdue: true,
      }),
    );
    expect(done).toHaveBeenCalled();
  });

  it('keeps a prepaid customer as before', async () => {
    post.mockResolvedValueOnce({ data: prepaid() });
    render(<AddCustomerDrawer open onClose={vi.fn()} onDone={vi.fn()} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Akagera Tours');
    await userEvent.click(screen.getByRole('button', { name: 'Add customer' }));
    expect(post).toHaveBeenCalledWith('/customers', expect.objectContaining({ name: 'Akagera Tours', billing: 'prepaid' }));
    expect(post.mock.calls[0][1]).not.toHaveProperty('payment_terms_days');
  });
});
