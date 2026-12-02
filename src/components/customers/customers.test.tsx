import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Card, CustomerRow, Statement } from './types';

const post = vi.fn();
vi.mock('@/lib/api', () => ({ default: { post: (...a: unknown[]) => post(...a), get: vi.fn(), patch: vi.fn() } }));

const { codeFromSearch, discountPhrase, discountWords } = await import('./types');
const { AddCustomerDrawer, CardsTable, CustomersTable, DiscountGrid, StatementTable, TopUpDrawer, discountProducts, discountsFrom, parseRwf } = await import('./views');
const { productName } = await import('@/lib/product-types');

const NOW = Date.parse('2026-11-22T10:00:00Z');
const row = (over: Partial<CustomerRow> = {}): CustomerRow => ({
  id: 'c1', kind: 'company', name: 'Kivu Logistics Ltd', contact_name: 'Eric Habimana', phone: null, balance: 412000,
  low_balance_alert: 100000, status: 'active', state: 'active', cards: 6, active_cards: 5,
  discounts: [{ product_type: 'GASOLINE', amount_per_unit: 20 }, { product_type: 'DIESEL', amount_per_unit: 20 }],
  month_sales: 1284000, month_discount: 15928, month_quantity: 796.4, last_used_at: '2026-11-22T07:14:00Z', ...over,
});
const card = (over: Partial<Card> = {}): Card => ({
  id: 'k1', code: 'K8TQ-CG52', number: 42, label: '··· 0042', holder_name: 'Eric Habimana', vehicle_plate: 'RAB 123 C',
  daily_limit: 100000, monthly_limit: null, used_today: 32260, used_month: 32260, last_used_at: '2026-11-22T07:14:00Z',
  status: 'active', deactivated_at: null, deactivated_reason: null, created_at: '2026-11-01T08:00:00Z', ...over,
});

describe('customer wording', () => {
  it('says a discount in a few words', () => {
    expect(discountWords([{ product_type: 'GASOLINE', amount_per_unit: 20 }, { product_type: 'DIESEL', amount_per_unit: 20 }])).toBe('20 RWF/L · gas, diesel');
    expect(discountWords([{ product_type: 'DIESEL', amount_per_unit: 30 }, { product_type: 'GASOLINE', amount_per_unit: 10 }])).toBe('diesel 30 · gas 10');
    expect(discountWords([])).toBe('No discount');
  });

  it('says a discount as a phrase, grouping products with the same amount', () => {
    const gasDiesel = [{ product_type: 'GASOLINE', amount_per_unit: 20 }, { product_type: 'DIESEL', amount_per_unit: 20 }];
    expect(discountPhrase(gasDiesel, productName)).toBe('20 RWF/L off gasoline and diesel');
    expect(discountPhrase([...gasDiesel.slice(0, 1), { product_type: 'DIESEL', amount_per_unit: 15 }], productName)).toBe('20 RWF/L off gasoline, 15 RWF/L off diesel');
    expect(discountPhrase([], productName)).toBe('no discount');
  });

  it('reads a search term as a card or voucher code only when it can be one', () => {
    expect(codeFromSearch('mp3u 6cey')).toBe('MP3U-6CEY');
    expect(codeFromSearch('MP3U-6CEY')).toBe('MP3U-6CEY');
    expect(codeFromSearch('Kivu')).toBeNull();
    expect(codeFromSearch('MINECOFIN')).toBeNull();
  });

  it('reads RWF as typed and keeps only real discounts', () => {
    expect(parseRwf('1,000,000')).toBe(1000000);
    expect(parseRwf(' ')).toBeNull();
    expect(discountsFrom({ GASOLINE: '20', DIESEL: '', EV_AC: '0' })).toEqual([{ product_type: 'GASOLINE', amount_per_unit: 20 }]);
  });

  it('offers discounts on what is sold now, keeping an old AC discount a customer still has', () => {
    render(<DiscountGrid value={{}} onChange={vi.fn()} companyName="City Gas" />);
    expect(screen.getByText(/at every City Gas station\./)).toBeTruthy();
    expect(screen.getAllByRole('textbox').map((i) => i.getAttribute('aria-label'))).toEqual([
      'Gasoline discount',
      'Diesel discount',
      'EV charging discount',
    ]);
    expect(discountProducts([{ product_type: 'EV_AC', amount_per_unit: 15 }])).toEqual(['GASOLINE', 'DIESEL', 'EV_AC', 'EV_DC_FAST']);
    expect(discountProducts([{ product_type: 'EV_AC', amount_per_unit: 0 }])).toEqual(['GASOLINE', 'DIESEL', 'EV_DC_FAST']);
    expect(discountProducts([{ product_type: 'EV_DC_ULTRA', amount_per_unit: 25 }])).toEqual(['GASOLINE', 'DIESEL', 'EV_DC_FAST', 'EV_DC_ULTRA']);
  });
});

describe('CustomersTable', () => {
  it('shows each state, colours a low or empty balance, and opens a row', async () => {
    const open = vi.fn();
    render(
      <CustomersTable
        now={NOW}
        onOpen={open}
        rows={[row(), row({ id: 'c2', name: 'Volcano Express', balance: 38500, state: 'low_balance' }), row({ id: 'c3', name: 'Akagera Tours', balance: 0, state: 'empty' })]}
      />,
    );
    expect(screen.getByText('Low balance')).toBeTruthy();
    expect(screen.getByText('No balance')).toBeTruthy();
    expect(screen.getByText('38,500').className).toContain('text-warning');
    expect(screen.getByText('38,500').className).not.toContain('font-semibold');
    expect(screen.getByRole('columnheader', { name: 'This month' })).toBeTruthy();
    expect(screen.getByText('0').className).toContain('text-danger');
    expect(screen.getAllByText('20 RWF/L · gas, diesel')).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: /^Volcano Express/ }));
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'c2' }));
  });
});

describe('CardsTable', () => {
  it('lets only an admin stop or reactivate a card; everyone can print', async () => {
    const stop = vi.fn();
    const { rerender } = render(<CardsTable now={NOW} cards={[card()]} canManage={false} onStop={stop} onReactivate={vi.fn()} onPrint={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Actions for card ··· 0042' }));
    expect(screen.queryByText('Stop card…')).toBeNull();
    expect(screen.getByText('Print card')).toBeTruthy();
    rerender(<CardsTable now={NOW} cards={[card({ used_today: 100000 })]} canManage onStop={stop} onReactivate={vi.fn()} onPrint={vi.fn()} />);
    expect(screen.getByText('Limit reached')).toBeTruthy();
    await userEvent.click(screen.getByText('Stop card…'));
    expect(stop).toHaveBeenCalled();
  });

  it('says why a stopped card was stopped', () => {
    render(<CardsTable now={NOW} cards={[card({ status: 'deactivated', deactivated_at: '2026-11-15T08:00:00Z', deactivated_reason: 'Reported lost' })]} canManage onStop={vi.fn()} onReactivate={vi.fn()} onPrint={vi.fn()} />);
    expect(screen.getByText('Deactivated')).toBeTruthy();
    expect(screen.getByText('Stopped: Reported lost')).toBeTruthy();
  });
});

describe('StatementTable', () => {
  it('lists the newest first, with a sign on every amount', () => {
    const statement: Statement = {
      customer: { id: 'c1', name: 'Kivu' }, from: '2026-11-01', to: '2026-11-22', opening_balance: 0, closing_balance: 17740,
      entries: [
        { id: 'e1', kind: 'topup', at: '2026-11-19T08:00:00Z', amount: 50000, balance_after: 50000, method: 'bank', reference: 'BK 88231', note: null, received_on: '2026-11-19', sale: null },
        { id: 'e2', kind: 'sale', at: '2026-11-22T07:14:00Z', amount: -32260, balance_after: 17740, method: null, reference: null, note: null, received_on: null,
          sale: { id: 's1', station: 'Kigali Central', pump_number: 1, product_type: 'GASOLINE', unit: 'L', quantity: 20, discount_amount: 400, total_amount: 32260, vehicle_plate: 'RAB 123 C', attendant: 'Aline Uwase', card: '··· 0042', at: '2026-11-22T07:14:00Z' } },
      ],
    };
    render(<StatementTable statement={statement} now={NOW} />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('Kigali Central · Pump 1')).toBeTruthy();
    expect(within(rows[0]).getByText('··· 0042 · RAB 123 C · Aline Uwase')).toBeTruthy();
    expect(rows[0].textContent).toContain('−32,260');
    expect(within(rows[1]).getByText('Top-up · bank transfer')).toBeTruthy();
    expect(rows[1].textContent).toContain('+50,000');
  });

  it("names a sale on a charger's connector as the API labels it", () => {
    const statement: Statement = {
      customer: { id: 'c1', name: 'Kivu' }, from: '2026-11-01', to: '2026-11-22', opening_balance: 0, closing_balance: 0,
      entries: [
        { id: 'e2', kind: 'sale', at: '2026-11-22T07:14:00Z', amount: -8170, balance_after: 0, method: null, reference: null, note: null, received_on: null,
          sale: { id: 's1', station: 'Kigali Central', pump_number: 9, pump_label: 'Charger 8 · connector 2', product_type: 'EV_DC_FAST', unit: 'KWH', quantity: 21.5, discount_amount: 0, total_amount: 8170, vehicle_plate: null, attendant: 'Aline Uwase', card: null, at: '2026-11-22T07:14:00Z' } },
      ],
    };
    render(<StatementTable statement={statement} now={NOW} />);
    expect(screen.getByText('Kigali Central · Charger 8 · connector 2')).toBeTruthy();
  });
});

describe('CustomersTable month column', () => {
  it('names the month column as the page asks', () => {
    render(<CustomersTable now={NOW} onOpen={vi.fn()} rows={[row()]} monthLabel="Nov sales" />);
    expect(screen.getByRole('columnheader', { name: 'Nov sales' })).toBeTruthy();
  });
});

describe('AddCustomerDrawer', () => {
  it('says what a customer is in the head, and keeps the balance alert', () => {
    render(<AddCustomerDrawer open onClose={vi.fn()} onDone={vi.fn()} companyName="City Gas" />);
    const panel = screen.getByRole('dialog', { name: 'Add customer' });
    expect(document.getElementById(panel.getAttribute('aria-describedby')!)?.textContent).toBe(
      'A company, institution or person. Their cards share one prepaid balance.',
    );
    expect(screen.getByLabelText('Alert managers below, RWF · optional')).toBeTruthy();
  });
});

describe('TopUpDrawer', () => {
  afterEach(() => vi.useRealTimers());

  it('writes the day received out, and sends the day picked', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-22T10:00:00Z'));
    post.mockResolvedValueOnce({ data: { balance_after: 462000 } });
    render(<TopUpDrawer customer={{ id: 'c1', name: 'Kivu Logistics Ltd', balance: 412000 }} open onClose={vi.fn()} onDone={vi.fn()} />);
    const day = screen.getByLabelText('Date received') as HTMLInputElement;
    expect(day.value).toBe('22 Nov 2026');
    await userEvent.clear(day);
    await userEvent.type(day, '20 Nov 2026{Enter}');
    await userEvent.type(screen.getByLabelText('Amount, RWF'), '50,000');
    await userEvent.click(screen.getByRole('button', { name: 'Record top-up' }));
    expect(post).toHaveBeenLastCalledWith('/customers/c1/topups', expect.objectContaining({ amount: 50000, received_on: '2026-11-20' }));
  });

  it('shows the balance after, and sends the top-up in whole RWF', async () => {
    post.mockResolvedValueOnce({ data: { balance_after: 1412000 } });
    const done = vi.fn();
    render(<TopUpDrawer customer={{ id: 'c1', name: 'Kivu Logistics Ltd', balance: 412000 }} open onClose={vi.fn()} onDone={done} />);
    await userEvent.type(screen.getByLabelText('Amount, RWF'), '1,000,000');
    expect(screen.getByText('RWF 1,412,000')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Reference'), 'BK 88412');
    await userEvent.click(screen.getByRole('button', { name: 'Record top-up' }));
    expect(post).toHaveBeenCalledWith('/customers/c1/topups', expect.objectContaining({ amount: 1000000, method: 'bank', reference: 'BK 88412' }));
    expect(done).toHaveBeenCalledWith(1000000);
  });
});
