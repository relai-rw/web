import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const patch = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { patch: (...a: unknown[]) => patch(...a), delete: vi.fn(), get: vi.fn(), post: vi.fn() },
}));

const { SaleDrawer, discountPerUnit } = await import('./SaleDrawer');
type Sale = NonNullable<Parameters<typeof SaleDrawer>[0]['sale']>;

/** The design's sale: 20 L on a card, part balance and part MoMo. */
const sale = (over: Partial<Sale> = {}): Sale => ({
  id: 't1',
  timestamp: '2026-11-20T12:02:00Z',
  quantity: 20,
  unit: 'L',
  unit_price: 1613,
  product_type: 'GASOLINE',
  total_amount: 32260,
  payment_method: 'ACCOUNT',
  vehicle_plate: 'RAB 123 C',
  customer_phone: '078 812 3456',
  sale_status: 'locked',
  is_flagged: false,
  flag_reason: null,
  is_offline: false,
  synced_at: '2026-11-20T12:02:05Z',
  created_at: '2026-11-20T12:02:05Z',
  voided_at: null,
  void_reason: null,
  users: { id: 'u', name: 'Aline Uwase' },
  pumps: { pump_number: 1, product_type: 'GASOLINE' },
  list_unit_price: 1633,
  discount_amount: 400,
  prepaid_amount: 12000,
  other_amount: 20260,
  other_method: 'MOMO',
  customers: { id: 'c', name: 'Kivu Logistics Ltd' },
  customer_cards: { id: 'k', number: 42, vehicle_plate: 'RAB 123 C' },
  vouchers: null,
  tax_type: 'B',
  tax_rate: 18,
  vat_amount: 4921.02,
  ...over,
});

const detail = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!;
/** The footer's buttons; the drawer's own close button is also named Close. */
const footer = () => within(document.querySelector<HTMLElement>('.ant-drawer-footer')!);

describe('SaleDrawer', () => {
  it('lays a card sale out as the design does', () => {
    render(<SaleDrawer sale={sale()} stationName="Kigali Central" canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.getByText('Fri 20 Nov, 14:02 · Kigali Central')).toBeTruthy();
    expect(screen.getByText('Completed')).toBeTruthy();
    expect(within(detail('Pump')).getByText('Pump 1 · Gasoline')).toBeTruthy();
    expect(within(detail('List price')).getByText('RWF 1,633 per litre')).toBeTruthy();
    expect(within(detail('Card')).getByText('··· 0042 · RAB 123 C')).toBeTruthy();
    expect(within(detail('Card discount')).getByText('−RWF 400 · 20 RWF/L')).toBeTruthy();
    // VAT is newer than the design and takes its row style.
    expect(within(detail('VAT · B 18%')).getByText('RWF 4,921.02')).toBeTruthy();
    // The plate is on the card line, and the phone on the MoMo part, so neither repeats.
    expect(screen.queryByText('Plate', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Customer phone', { selector: 'dt' })).toBeNull();
    expect(screen.getByText('Paid two ways')).toBeTruthy();
    expect(screen.getByText('MoMo · 078 812 3456')).toBeTruthy();
    // A locked sale can no longer be undone.
    expect(screen.queryByText('Undoing this sale refunds the balance')).toBeNull();
    expect(footer().getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(footer().getByRole('button', { name: 'Flag for review' })).toBeTruthy();
  });

  it('says what undoing gives back while the sale can still be undone', () => {
    render(<SaleDrawer sale={sale({ sale_status: 'pending' })} canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.getByText('Undoing this sale refunds the balance')).toBeTruthy();
    expect(
      screen.getByText(/RWF 12,000 goes back on Kivu Logistics Ltd's balance\. Give back the MoMo part as you normally would\./),
    ).toBeTruthy();
  });

  it('opens the flag form from the footer without sending it, then flags with the reason', async () => {
    patch.mockResolvedValueOnce({ data: {} });
    const onChanged = vi.fn();
    render(<SaleDrawer sale={sale()} canFlag onClose={vi.fn()} onChanged={onChanged} />);
    await userEvent.click(screen.getByRole('button', { name: 'Flag for review' }));
    expect(screen.getByLabelText('Why flag this sale')).toBeTruthy();
    expect(screen.queryByText(/Give a reason/)).toBeNull();
    expect(patch).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Why flag this sale'), 'Card used on a second car');
    await userEvent.click(screen.getByRole('button', { name: 'Flag for review' }));
    expect(patch).toHaveBeenCalledWith('/transactions/t1/flag', { reason: 'Card used on a second car' });
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ is_flagged: true, flag_reason: 'Card used on a second car' }));
  });

  it('opens on the flag form from the row menu', () => {
    render(<SaleDrawer sale={sale()} canFlag focusFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.getByLabelText('Why flag this sale')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('only lets the company flag; the platform admin gets Close', () => {
    render(<SaleDrawer sale={sale({ payment_method: 'CASH', prepaid_amount: null, other_amount: null, other_method: null })} canFlag={false} onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Flag for review' })).toBeNull();
    expect(footer().getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(within(detail('Payment')).getByText('Cash')).toBeTruthy();
  });
});

describe('SaleDrawer on account', () => {
  const onAccount = (over: Partial<Sale> = {}) =>
    sale({ payment_method: 'INVOICE', prepaid_amount: 0, other_amount: 0, other_method: null, invoice_id: null, ...over });

  it('says a sale on account is not invoiced yet', () => {
    render(<SaleDrawer sale={onAccount()} canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(within(detail('Payment')).getByText('On account')).toBeTruthy();
    expect(within(detail('Invoice')).getByText('Not invoiced yet')).toBeTruthy();
    expect(screen.queryByText('Paid in advance')).toBeNull();
    expect(screen.queryByText(/refunds the balance/)).toBeNull();
  });

  it('links to the invoice it is on', () => {
    render(<SaleDrawer sale={onAccount({ invoice_id: 'i1' })} canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(within(detail('Invoice')).getByRole('link', { name: 'Open the invoice' }).getAttribute('href')).toBe('/invoices?invoice=i1');
  });

  it('names the payment On account in lists and filters', async () => {
    const { PAY, payLabel } = await import('./pay');
    const { isPaymentFilter } = await import('@/lib/links');
    expect(PAY.INVOICE).toBe('On account');
    expect(payLabel({ payment_method: 'INVOICE', other_amount: 0, other_method: null })).toBe('On account');
    expect(isPaymentFilter('INVOICE')).toBe(true);
  });
});

describe('SaleDrawer by cheque', () => {
  const byCheque = (over: Partial<Sale> = {}) =>
    sale({ payment_method: 'CHEQUE', prepaid_amount: 0, other_amount: 0, other_method: null, cheque_number: '004512', cheque_bank: 'Bank of Kigali', ...over });

  it('shows the cheque number and its bank', () => {
    render(<SaleDrawer sale={byCheque()} canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(within(detail('Payment')).getByText('Cheque')).toBeTruthy();
    expect(within(detail('Cheque number')).getByText('004512')).toBeTruthy();
    expect(within(detail('Bank')).getByText('Bank of Kigali')).toBeTruthy();
    expect(screen.queryByText('Paid in advance')).toBeNull();
  });

  it('says so when an older response has no cheque details, and shows none on other sales', () => {
    const { unmount } = render(<SaleDrawer sale={byCheque({ cheque_number: null, cheque_bank: undefined })} canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(within(detail('Cheque number')).getByText('Not recorded')).toBeTruthy();
    unmount();
    render(<SaleDrawer sale={sale({ payment_method: 'CASH', prepaid_amount: 0, other_amount: 0, other_method: null })} canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.queryByText('Cheque number')).toBeNull();
  });

  it('names the payment Cheque in lists and filters', async () => {
    const { PAY, PAY_DOT, payLabel } = await import('./pay');
    const { isPaymentFilter, transactionsHref } = await import('@/lib/links');
    expect(PAY.CHEQUE).toBe('Cheque');
    expect(PAY_DOT.CHEQUE).toBeTruthy();
    expect(payLabel({ payment_method: 'CHEQUE', other_amount: 0, other_method: null })).toBe('Cheque');
    expect(isPaymentFilter('CHEQUE')).toBe(true);
    expect(transactionsHref({ payment: 'CHEQUE' })).toBe('/transactions?payment=CHEQUE');
  });
});

describe('discountPerUnit', () => {
  it('is the list price less the price paid, per litre or kWh', () => {
    expect(discountPerUnit({ list_unit_price: 1633, unit_price: 1613, discount_amount: 400, quantity: 20, unit: 'L' })).toBe('20 RWF/L');
    expect(discountPerUnit({ list_unit_price: null, unit_price: 380, discount_amount: 150, quantity: 30, unit: 'KWH' })).toBe('5 RWF/kWh');
    expect(discountPerUnit({ list_unit_price: 1633, unit_price: 1633, discount_amount: 0, quantity: 20, unit: 'L' })).toBeNull();
  });
});
