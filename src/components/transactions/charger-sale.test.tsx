import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChargingSession } from '@/components/chargers/data';

const get = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
let search = '';
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const { SaleDrawer, findSale } = await import('./SaleDrawer');
const { readSaleLink, transactionsHref } = await import('@/lib/links');
const { useAuthStore } = await import('@/store/auth-store');
const { useStationStore } = await import('@/store/station-store');
const { default: TransactionsPage } = await import('@/app/(dashboard)/transactions/page');
type Sale = NonNullable<Parameters<typeof SaleDrawer>[0]['sale']>;

const sale = (over: Partial<Sale> = {}): Sale => ({
  id: 't9',
  timestamp: '2026-11-30T08:33:10Z',
  quantity: 23.4,
  unit: 'KWH',
  unit_price: 450,
  product_type: 'EV_DC_FAST',
  total_amount: 10530,
  payment_method: 'MOMO',
  vehicle_plate: null,
  customer_phone: null,
  sale_status: 'locked',
  is_flagged: false,
  flag_reason: null,
  is_offline: false,
  synced_at: '2026-11-30T08:33:12Z',
  created_at: '2026-11-30T08:33:12Z',
  voided_at: null,
  void_reason: null,
  users: { id: 'u1', name: 'Aline Uwase' },
  pumps: { pump_number: 6, product_type: 'EV_DC_FAST' },
  charging_session_id: 'ses2',
  ...over,
});

const pumpSale = sale({
  id: 't1',
  timestamp: '2026-11-30T08:10:00Z',
  quantity: 20,
  unit: 'L',
  unit_price: 1633,
  product_type: 'GASOLINE',
  total_amount: 32660,
  payment_method: 'CASH',
  pumps: { pump_number: 1, product_type: 'GASOLINE' },
  charging_session_id: null,
});

const session: ChargingSession = {
  id: 'ses2',
  ocpp_transaction_id: 4522,
  charge_point_id: 'cp1',
  charger_name: 'Charger 1',
  connector_id: 2,
  pump_id: 'p6',
  pump_number: 6,
  station_id: 's1',
  product_type: 'EV_DC_FAST',
  unit_price: 450,
  id_tag: null,
  kwh: 23.4,
  amount: 10530,
  power_kw: null,
  soc_percent: null,
  started_at: '2026-11-30T07:20:00Z',
  stopped_at: '2026-11-30T08:30:00Z',
  stop_reason: 'EVDisconnected',
  received_late: false,
  status: 'paid',
  claimed_by: { id: 'u1', name: 'Aline Uwase' },
  claimed_at: '2026-11-30T08:31:00Z',
  shift_id: 'sh1',
  transaction_id: 't9',
  sale: { id: 't9', payment_method: 'MOMO', total_amount: 10530, timestamp: '2026-11-30T08:33:10Z', ebm_status: null },
  unpaid_reason: null,
  void_reason: null,
  resolved_at: '2026-11-30T08:33:10Z',
  resolved_by: { id: 'u1', name: 'Aline Uwase' },
};

beforeEach(() => {
  get.mockReset();
  search = '';
  useStationStore.setState({
    currentStation: { id: 's1', companyId: 'c1', name: 'Kicukiro', location: '', isActive: true, createdAt: '', updatedAt: '' },
  });
  useAuthStore.setState({ user: { id: 'm1', role: 'MANAGER' } as never });
});

const detail = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!;

describe('links to a sale', () => {
  it('carries the sale and when it was made, and reads them back', () => {
    const href = transactionsHref({ from: '2026-11-30', to: '2026-11-30', sale: 't9', at: '2026-11-30T08:33:10Z' });
    const q = new URL(href, 'https://x').searchParams;
    expect(readSaleLink(q)).toEqual({ sale: 't9', at: '2026-11-30T08:33:10Z' });
    expect(readSaleLink(new URLSearchParams('sale=t9'))).toBeUndefined();
    expect(readSaleLink(new URLSearchParams('sale=t9&at=yesterday'))).toBeUndefined();
    expect(readSaleLink(new URLSearchParams('sale=<x>&at=2026-11-30T08:33:10Z'))).toBeUndefined();
  });

  it('finds a sale by id among the station’s sales made within a minute of it', async () => {
    get.mockResolvedValue({ data: { data: [pumpSale, sale()] } });
    expect(await findSale('s1', 't9', '2026-11-30T08:33:10.123456+00:00')).toEqual(sale());
    expect(get).toHaveBeenCalledWith('/transactions', {
      params: {
        station_id: 's1',
        from: '2026-11-30T08:32:10.123Z',
        to: '2026-11-30T08:34:10.123Z',
        include_voided: true,
        page: 1,
        limit: 100,
      },
    });
    expect(await findSale('s1', 'gone', '2026-11-30T08:33:10Z')).toBeNull();
  });
});

describe('a charger sale in its drawer', () => {
  it('says it came from a charge and opens its session', async () => {
    const onOpenCharge = vi.fn();
    render(<SaleDrawer sale={sale()} canFlag onClose={vi.fn()} onChanged={vi.fn()} onOpenCharge={onOpenCharge} />);
    await userEvent.click(within(detail('From a charge')).getByRole('button', { name: 'Open the session' }));
    expect(onOpenCharge).toHaveBeenCalled();
  });

  it('says so in words when it cannot open it, and says nothing for a pump sale', () => {
    const { unmount } = render(<SaleDrawer sale={sale()} canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(within(detail('From a charge')).getByText('kWh and amount from the charger')).toBeTruthy();
    unmount();
    render(<SaleDrawer sale={pumpSale} canFlag onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.queryByText('From a charge', { selector: 'dt' })).toBeNull();
  });
});

describe('charger sales on the Transactions page', () => {
  const respond = (rows: Sale[]) =>
    get.mockImplementation(async (url: string) => {
      if (url === '/transactions') return { data: { data: rows, pagination: { total: rows.length } } };
      if (url === '/transactions/summary') return { data: { sales: rows.length, revenue: 0, liters: 0, kwh: 0, pending: 0, voided: 0 } };
      if (url === '/charging-sessions/ses2') return { data: { ...session, samples: [] } };
      return { data: [] };
    });

  it('marks a charger sale and opens its charge, which leads back to the sale', async () => {
    respond([sale(), pumpSale]);
    render(<TransactionsPage />);
    const charge = await screen.findByRole('button', { name: 'Charge: open the session for the sale at Mon 30 Nov, 10:33' });
    // Only the charger sale has one.
    expect(screen.getAllByRole('button', { name: /^Charge: open the session/ })).toHaveLength(1);
    await userEvent.click(charge);
    expect(await screen.findByText('Charger 1 · connector 2')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/charging-sessions/ses2', { headers: { 'x-no-cache': '1' } });
    expect(await screen.findByText('Taken by', { selector: 'dt' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Open the sale' }));
    expect(await screen.findByText('From a charge', { selector: 'dt' })).toBeTruthy();
    expect(screen.queryByText('Charger 1 · connector 2')).toBeNull();
  });

  it('opens the sale a session view linked to', async () => {
    search = 'from=2026-11-30&to=2026-11-30&sale=t9&at=2026-11-30T08%3A33%3A10Z';
    respond([pumpSale, sale()]);
    render(<TransactionsPage />);
    expect(await screen.findByText('From a charge', { selector: 'dt' })).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/transactions', {
      params: expect.objectContaining({ station_id: 's1', from: '2026-11-30T08:32:10.000Z', to: '2026-11-30T08:34:10.000Z' }),
    });
  });
});
