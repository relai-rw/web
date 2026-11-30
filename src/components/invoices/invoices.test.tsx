import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Invoice, InvoicePayment, InvoiceRow } from './data';

const get = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: vi.fn() },
}));

const {
  checkPayment,
  checkReason,
  createInvoice,
  dayLabel,
  downloadInvoicePdf,
  invoiceState,
  issueInvoice,
  leftToPay,
  listInvoices,
  periodLabel,
  recordInvoicePayment,
  removeInvoicePayment,
  sendInvoice,
  voidInvoice,
} = await import('./data');
const { CustomerInvoicesPanel, InvoicePanel, InvoicesTable, RecordPaymentPanel } = await import('./views');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

const row = (over: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id: 'i1',
  number: 'INV-00012',
  customer: { id: 'c1', name: 'Kivu Logistics Ltd' },
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  status: 'issued',
  overdue: false,
  sales_count: 42,
  total: 1250000,
  vat_amount: 190678,
  paid_amount: 0,
  due_on: '2026-12-31',
  issued_at: '2026-12-01T07:00:00Z',
  emailed_at: '2026-12-01T07:00:05Z',
  emailed_to: 'accounts@kivu.rw',
  created_at: '2026-12-01T00:05:00Z',
  auto: true,
  ...over,
});

const payment = (over: Partial<InvoicePayment> = {}): InvoicePayment => ({
  id: 'p1',
  amount: 500000,
  method: 'bank',
  reference: 'BK 88231',
  received_on: '2026-12-05',
  note: null,
  recorded_by_name: 'Claudine Mukamana',
  created_at: '2026-12-05T09:00:00Z',
  removed_at: null,
  remove_reason: null,
  ...over,
});

const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  ...row(),
  customer: { id: 'c1', name: 'Kivu Logistics Ltd', kind: 'company', email: 'accounts@kivu.rw', tin: '101234567', phone: null },
  void_reason: null,
  voided_at: null,
  lines: [
    {
      id: 'l1',
      timestamp: '2026-11-03T06:14:00Z',
      station_name: 'Kigali Central',
      pump_label: 'Pump 2',
      product_type: 'DIESEL',
      quantity: 120,
      unit: 'L',
      unit_price: 1580,
      list_unit_price: 1600,
      discount_amount: 2400,
      total_amount: 189600,
      vat_amount: 28922,
      vehicle_plate: 'RAB 123 C',
      card_label: '··· 0042',
      attendant_name: 'Aline Uwase',
    },
  ],
  payments: [],
  ...over,
});

/** Answers GET /invoices/:id with the invoice given, as many times as it is asked. */
const serve = (inv: Invoice) => get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/pdf') ? new Blob(['%PDF']) : inv }));

const footerButtons = async (inv: Invoice, canManage = true) => {
  serve(inv);
  render(<InvoicePanel invoiceId={inv.id} canManage={canManage} onClose={vi.fn()} />);
  const panel = await screen.findByRole('dialog', { name: inv.number });
  await within(panel).findByText('Sales on this invoice');
  return within(panel)
    .getAllByRole('button')
    .map((b) => b.textContent?.trim())
    .filter((t) => t && ['Void invoice', 'Issue and email', 'Issue invoice', 'Email again', 'Email invoice', 'Download PDF', 'Record payment'].includes(t));
};

describe('invoice wording', () => {
  it('writes periods and days as people read them', () => {
    expect(periodLabel('2026-11-01', '2026-11-30')).toBe('1 to 30 Nov 2026');
    expect(periodLabel('2026-11-30', '2026-12-06')).toBe('30 Nov to 6 Dec 2026');
    expect(periodLabel('2025-12-29', '2026-01-04')).toBe('29 Dec 2025 to 4 Jan 2026');
    expect(periodLabel('2026-11-30', '2026-11-30')).toBe('30 Nov 2026');
    expect(dayLabel('2026-12-31')).toBe('31 Dec 2026');
  });

  it('reads an issued invoice past due as overdue, and works out what is left', () => {
    expect(invoiceState(row())).toBe('issued');
    expect(invoiceState(row({ overdue: true }))).toBe('overdue');
    expect(invoiceState(row({ status: 'draft' }))).toBe('draft');
    expect(leftToPay(row({ paid_amount: 500000 }))).toBe(750000);
    expect(leftToPay(row({ paid_amount: 1300000 }))).toBe(0);
    expect(leftToPay(row({ status: 'void' }))).toBe(0);
  });
});

describe('payment checks', () => {
  const draft = { amount: '250,000', method: 'momo' as const, reference: ' MP2611 ', received: '2026-12-05', note: '' };

  it('builds the body, leaving out what was not filled in', () => {
    expect(checkPayment(draft, 750000, '2026-12-05')).toEqual({
      problems: {},
      body: { amount: 250000, method: 'momo', received_on: '2026-12-05', reference: 'MP2611' },
    });
  });

  it('refuses what the API would refuse', () => {
    const today = '2026-12-05';
    expect(checkPayment({ ...draft, amount: '' }, 750000, today).problems.amount).toBe('Enter the amount received.');
    expect(checkPayment({ ...draft, amount: '1200.50' }, 750000, today).problems.amount).toMatch(/whole RWF/);
    expect(checkPayment({ ...draft, amount: '0' }, 750000, today).problems.amount).toBe('Enter an amount above 0.');
    expect(checkPayment({ ...draft, amount: '750,001' }, 750000, today).problems.amount).toBe('That is more than the RWF 750,000 left to pay.');
    expect(checkPayment({ ...draft, amount: '750,000' }, 750000, today).body?.amount).toBe(750000);
    expect(checkPayment({ ...draft, received: '2026-12-06' }, 750000, today).problems.received).toMatch(/has not come yet/);
    expect(checkPayment({ ...draft, received: '' }, 750000, today).body).toBeNull();
  });

  it('asks for a reason of 3 to 300 characters', () => {
    expect(checkReason(' ab ')).toMatch(/at least 3 characters/);
    expect(checkReason('Dup')).toBeUndefined();
    expect(checkReason('x'.repeat(301))).toMatch(/300 characters/);
  });
});

describe('invoice API', () => {
  it('lists with only the filters given', async () => {
    get.mockResolvedValue({ data: { data: [], pagination: { page: 1, limit: 20, total: 0, total_pages: 0 }, totals: {} } });
    await listInvoices({ status: 'open', page: 1, limit: 20 });
    expect(get).toHaveBeenLastCalledWith('/invoices', { params: { status: 'open', page: 1, limit: 20 } });
    await listInvoices({ status: 'all', customerId: 'c1', page: 2, limit: 10 });
    expect(get).toHaveBeenLastCalledWith('/invoices', { params: { status: 'all', customerId: 'c1', page: 2, limit: 10 } });
  });

  it('posts each action where the contract puts it', async () => {
    post.mockResolvedValue({ data: row() });
    await createInvoice('c1');
    expect(post).toHaveBeenLastCalledWith('/invoices', { customer_id: 'c1' });
    await issueInvoice('i1', false);
    expect(post).toHaveBeenLastCalledWith('/invoices/i1/issue', { send_email: false });
    await sendInvoice('i1');
    expect(post).toHaveBeenLastCalledWith('/invoices/i1/send');
    await recordInvoicePayment('i1', { amount: 1000, method: 'cash', received_on: '2026-12-05' });
    expect(post).toHaveBeenLastCalledWith('/invoices/i1/payments', { amount: 1000, method: 'cash', received_on: '2026-12-05' });
    await removeInvoicePayment('p1', 'Recorded twice');
    expect(post).toHaveBeenLastCalledWith('/invoices/payments/p1/remove', { reason: 'Recorded twice' });
    await voidInvoice('i1', 'Wrong customer');
    expect(post).toHaveBeenLastCalledWith('/invoices/i1/void', { reason: 'Wrong customer' });
  });

  it('downloads the PDF as a file named after the invoice', async () => {
    const create = vi.fn(() => 'blob:pdf');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    get.mockResolvedValueOnce({ data: new Blob(['%PDF'], { type: 'application/pdf' }) });
    await downloadInvoicePdf('i1', 'INV-00012');
    expect(get).toHaveBeenCalledWith('/invoices/i1/pdf', { responseType: 'blob' });
    expect(create).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:pdf');
    click.mockRestore();
  });
});

describe('InvoicesTable', () => {
  it('shows each invoice with its due date, an overdue chip and its status, and opens a row', async () => {
    const open = vi.fn();
    render(
      <InvoicesTable
        rows={[row({ overdue: true, due_on: '2026-11-15', paid_amount: 200000 }), row({ id: 'i2', number: 'INV-00013', status: 'draft', due_on: null, issued_at: null })]}
        onOpen={open}
      />,
    );
    const [, overdue, draft] = screen.getAllByRole('row');
    expect(overdue.textContent).toContain('Kivu Logistics Ltd');
    expect(overdue.textContent).toContain('1 to 30 Nov 2026');
    expect(overdue.textContent).toContain('1,250,000');
    expect(overdue.textContent).toContain('200,000');
    expect(within(overdue).getByText('15 Nov 2026').className).toContain('text-danger');
    expect(within(overdue).getByText('Overdue')).toBeTruthy();
    expect(within(overdue).getByText('Issued')).toBeTruthy();
    expect(within(draft).getByText('Draft')).toBeTruthy();
    expect(within(draft).getByText('Not issued')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'INV-00013' }));
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'i2' }));
  });

  it('leaves the customer out on a customer’s own page', () => {
    render(<InvoicesTable rows={[row()]} onOpen={vi.fn()} showCustomer={false} />);
    expect(screen.queryByRole('columnheader', { name: 'Customer' })).toBeNull();
    expect(screen.queryByText('Kivu Logistics Ltd')).toBeNull();
  });
});

describe('InvoicePanel actions by status', () => {
  it('offers a draft to be issued and emailed, or voided', async () => {
    expect(await footerButtons(invoice({ status: 'draft', due_on: null, issued_at: null, emailed_at: null, emailed_to: null }))).toEqual([
      'Void invoice',
      'Issue and email',
    ]);
    expect(screen.getByText('Set when it is issued')).toBeTruthy();
  });

  it('issues a draft without email, and says the PDF must be sent another way', async () => {
    const draft = invoice({ status: 'draft', due_on: null, issued_at: null, emailed_at: null, emailed_to: null });
    const noEmail = { ...draft, customer: { ...draft.customer, email: null } };
    expect(await footerButtons(noEmail)).toEqual(['Void invoice', 'Issue invoice']);
    expect(screen.getByText('Kivu Logistics Ltd has no email address')).toBeTruthy();
    post.mockResolvedValueOnce({ data: { ...row(), emailed: false, email_problem: null } });
    await userEvent.click(screen.getByRole('button', { name: 'Issue invoice' }));
    expect(post).toHaveBeenCalledWith('/invoices/i1/issue', { send_email: false });
    expect(await screen.findByText('INV-00012 is issued.')).toBeTruthy();
    expect(screen.getByText(/Download the PDF and send it to them another way/)).toBeTruthy();
  });

  it('issues and emails a draft, then reloads it', async () => {
    const draft = invoice({ status: 'draft', due_on: null, issued_at: null, emailed_at: null, emailed_to: null });
    const changed = vi.fn();
    serve(draft);
    render(<InvoicePanel invoiceId="i1" canManage onClose={vi.fn()} onChanged={changed} />);
    post.mockResolvedValueOnce({ data: { ...row(), emailed: true, email_problem: null } });
    await userEvent.click(await screen.findByRole('button', { name: 'Issue and email' }));
    expect(post).toHaveBeenCalledWith('/invoices/i1/issue', { send_email: true });
    expect(await screen.findByText('INV-00012 is issued and emailed to accounts@kivu.rw.')).toBeTruthy();
    expect(changed).toHaveBeenCalled();
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('says so when the email could not be sent', async () => {
    serve(invoice({ status: 'draft', due_on: null, issued_at: null }));
    render(<InvoicePanel invoiceId="i1" canManage onClose={vi.fn()} />);
    post.mockResolvedValueOnce({ data: { ...row(), emailed: false, email_problem: 'The mailbox refused it.' } });
    await userEvent.click(await screen.findByRole('button', { name: 'Issue and email' }));
    expect(await screen.findByText('INV-00012 is issued, but the email was not sent')).toBeTruthy();
    expect(screen.getByText(/The mailbox refused it\./)).toBeTruthy();
  });

  it('offers an issued invoice with no payments every action, voiding included', async () => {
    expect(await footerButtons(invoice())).toEqual(['Void invoice', 'Email again', 'Download PDF', 'Record payment']);
    expect(screen.getByText('To accounts@kivu.rw · Tue 1 Dec, 09:00')).toBeTruthy();
    expect(screen.getByText('No payments recorded yet.')).toBeTruthy();
  });

  it('says Email invoice, not again, when it was never emailed', async () => {
    expect(await footerButtons(invoice({ emailed_at: null, emailed_to: null }))).toEqual(['Void invoice', 'Email invoice', 'Download PDF', 'Record payment']);
  });

  it('does not offer to void an invoice that has a payment', async () => {
    expect(await footerButtons(invoice({ paid_amount: 500000, payments: [payment()] }))).toEqual(['Email again', 'Download PDF', 'Record payment']);
    expect(screen.getByText('RWF 750,000', { selector: 'span' })).toBeTruthy();
  });

  it('keeps a removed payment from blocking voiding, and shows it struck out with its reason', async () => {
    const removed = payment({ removed_at: '2026-12-06T08:00:00Z', remove_reason: 'Recorded twice' });
    expect(await footerButtons(invoice({ payments: [removed] }))).toContain('Void invoice');
    expect(screen.getByText('Removed')).toBeTruthy();
    expect(screen.getByText(/Recorded twice/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Remove the payment/ })).toBeNull();
  });

  it('offers a paid invoice only its PDF', async () => {
    expect(await footerButtons(invoice({ status: 'paid', paid_amount: 1250000, payments: [payment({ amount: 1250000 })] }))).toEqual(['Download PDF']);
  });

  it('lets a station manager read and download, nothing more', async () => {
    expect(await footerButtons(invoice({ paid_amount: 500000, payments: [payment()] }), false)).toEqual(['Download PDF']);
    expect(screen.queryByRole('button', { name: /^Remove the payment/ })).toBeNull();
  });

  it('lists the sales on the invoice', async () => {
    await footerButtons(invoice());
    const line = screen.getAllByRole('row')[1];
    expect(line.textContent).toContain('Tue 3 Nov, 08:14');
    expect(line.textContent).toContain('Kigali Central · Pump 2 · Diesel');
    expect(line.textContent).toContain('RAB 123 C');
    expect(line.textContent).toContain('Card ··· 0042');
    expect(line.textContent).toContain('120.0 L');
    expect(line.textContent).toContain('at 1,580 per litre');
    expect(line.textContent).toContain('189,600');
  });

  it('downloads the PDF', async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:pdf'), revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await footerButtons(invoice({ status: 'paid', paid_amount: 1250000 }));
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(get).toHaveBeenCalledWith('/invoices/i1/pdf', { responseType: 'blob' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    click.mockRestore();
  });

  it('voids with a reason', async () => {
    await footerButtons(invoice());
    await userEvent.click(screen.getByRole('button', { name: 'Void invoice' }));
    const form = await screen.findByRole('dialog', { name: 'Void INV-00012' });
    expect(form.textContent).toContain('Its 42 sales go back to not yet invoiced');
    await userEvent.type(within(form).getByLabelText('Reason'), 'no');
    await userEvent.click(within(form).getByRole('button', { name: 'Void invoice' }));
    expect(within(form).getByText(/at least 3 characters/)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    post.mockResolvedValueOnce({ data: row({ status: 'void' }) });
    await userEvent.type(within(form).getByLabelText('Reason'), 't this customer');
    await userEvent.click(within(form).getByRole('button', { name: 'Void invoice' }));
    expect(post).toHaveBeenCalledWith('/invoices/i1/void', { reason: 'not this customer' });
    expect(await screen.findByText('INV-00012 is void. Its sales can go on the next invoice.')).toBeTruthy();
  });

  it('removes a wrong payment with a reason', async () => {
    await footerButtons(invoice({ paid_amount: 500000, payments: [payment()] }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove the payment of RWF 500,000 received 5 Dec 2026' }));
    const form = await screen.findByRole('dialog', { name: 'Remove this payment' });
    post.mockResolvedValueOnce({ data: row() });
    await userEvent.type(within(form).getByLabelText('Reason'), 'Recorded twice');
    await userEvent.click(within(form).getByRole('button', { name: 'Remove payment' }));
    expect(post).toHaveBeenCalledWith('/invoices/payments/p1/remove', { reason: 'Recorded twice' });
    expect(await screen.findByText('The payment of RWF 500,000 was removed. It is back in left to pay.')).toBeTruthy();
  });

  it('shows a load failure with a way to try again', async () => {
    get.mockRejectedValueOnce(new Error('Network Error'));
    render(<InvoicePanel invoiceId="i1" canManage onClose={vi.fn()} />);
    expect(await screen.findByText('This invoice could not be loaded.')).toBeTruthy();
    serve(invoice());
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Sales on this invoice')).toBeTruthy();
  });
});

describe('RecordPaymentPanel', () => {
  // 5 Dec 2026, 12:00 in Kigali.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  const inv = invoice({ paid_amount: 500000 });

  it('starts at what is left to pay and today, and sends the payment', async () => {
    post.mockResolvedValueOnce({ data: row({ paid_amount: 1250000, status: 'paid' }) });
    const done = vi.fn();
    render(<RecordPaymentPanel invoice={inv} onClose={vi.fn()} onDone={done} />);
    const amount = screen.getByLabelText('Amount, RWF') as HTMLInputElement;
    expect(amount.value).toBe('750,000');
    expect((screen.getByLabelText('Received on') as HTMLInputElement).value).toBe('5 Dec 2026');
    expect(screen.getByText('Left to pay: RWF 750,000')).toBeTruthy();
    await userEvent.click(screen.getByText('Cheque'));
    await userEvent.type(screen.getByLabelText('Reference · optional'), 'CHQ 004411');
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(post).toHaveBeenCalledWith('/invoices/i1/payments', { amount: 750000, method: 'cheque', received_on: '2026-12-05', reference: 'CHQ 004411' });
    expect(done).toHaveBeenCalledWith(750000);
  });

  it('takes a part payment and shows what will be left', async () => {
    post.mockResolvedValueOnce({ data: row() });
    render(<RecordPaymentPanel invoice={inv} onClose={vi.fn()} onDone={vi.fn()} />);
    const amount = screen.getByLabelText('Amount, RWF');
    await userEvent.clear(amount);
    await userEvent.type(amount, '250,000');
    expect(screen.getByText('RWF 500,000')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(post).toHaveBeenCalledWith('/invoices/i1/payments', expect.objectContaining({ amount: 250000, method: 'bank' }));
  });

  it('refuses more than is left before sending', async () => {
    render(<RecordPaymentPanel invoice={inv} onClose={vi.fn()} onDone={vi.fn()} />);
    const amount = screen.getByLabelText('Amount, RWF');
    await userEvent.clear(amount);
    await userEvent.type(amount, '800000');
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(screen.getByText('That is more than the RWF 750,000 left to pay.')).toBeTruthy();
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    expect(post).not.toHaveBeenCalled();
  });

  it('shows the API’s refusal and stays open', async () => {
    post.mockRejectedValueOnce(new Error('That is more than is left to pay on this invoice.'));
    const done = vi.fn();
    render(<RecordPaymentPanel invoice={inv} onClose={vi.fn()} onDone={done} />);
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('That is more than is left to pay on this invoice.')).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
  });
});

describe('CustomerInvoicesPanel', () => {
  const list = (rows: InvoiceRow[]) => ({
    data: { data: rows, pagination: { page: 1, limit: 10, total: rows.length, total_pages: 1 }, totals: { drafts: 0, outstanding: 0, overdue: 0, overdue_count: 0 } },
  });
  const customer = { id: 'c1', name: 'Kivu Logistics Ltd', billing: 'invoice' as const, billing_period: 'monthly' as const };

  it('lists the customer’s invoices of every status', async () => {
    get.mockResolvedValue(list([row()]));
    render(<CustomerInvoicesPanel customer={customer} canManage onChanged={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'INV-00012' })).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/invoices', { params: { status: 'all', customerId: 'c1', page: 1, limit: 10 } });
  });

  it('creates an invoice now and opens the draft', async () => {
    get.mockImplementation((url: string) => Promise.resolve(url === '/invoices' ? list([]) : { data: invoice({ id: 'i9', number: 'INV-00019', status: 'draft' }) }));
    const changed = vi.fn();
    render(<CustomerInvoicesPanel customer={customer} canManage onChanged={changed} />);
    expect(await screen.findByText(/No invoices yet\. Sales on account are invoiced at the end of each month, or create one now\./)).toBeTruthy();
    post.mockResolvedValueOnce({ data: row({ id: 'i9', number: 'INV-00019', status: 'draft', sales_count: 7, total: 412000 }) });
    await userEvent.click(screen.getByRole('button', { name: 'Create invoice now' }));
    expect(post).toHaveBeenCalledWith('/invoices', { customer_id: 'c1' });
    expect(await screen.findByText('INV-00019 is drafted: 7 sales, RWF 412,000. Check it, then issue it.')).toBeTruthy();
    expect(await screen.findByRole('dialog', { name: 'INV-00019' })).toBeTruthy();
    expect(changed).toHaveBeenCalled();
  });

  it('says when there is nothing to invoice', async () => {
    get.mockResolvedValue(list([]));
    post.mockRejectedValueOnce(new Error('No sales on account to invoice up to that day.'));
    render(<CustomerInvoicesPanel customer={customer} canManage onChanged={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create invoice now' }));
    expect(await screen.findByText('No sales on account to invoice up to that day.')).toBeTruthy();
  });

  it('keeps creating to company admins, and hides itself for a prepaid customer with no invoices', async () => {
    get.mockResolvedValue(list([]));
    const { unmount } = render(<CustomerInvoicesPanel customer={customer} canManage={false} onChanged={vi.fn()} />);
    expect(await screen.findByText(/invoiced at the end of each month\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create invoice now' })).toBeNull();
    unmount();
    render(<CustomerInvoicesPanel customer={{ ...customer, billing: 'prepaid' }} canManage onChanged={vi.fn()} />);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Invoices')).toBeNull();
  });
});
