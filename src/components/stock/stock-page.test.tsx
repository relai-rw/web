import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Restock, StockLevel, TankLevel } from './data';

const get = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const { useAuthStore } = await import('@/store/auth-store');
const { useStationStore } = await import('@/store/station-store');
const { default: StockPage } = await import('@/app/(dashboard)/stock/page');

/** 16:00 on Thursday 10 Dec 2026 in Kigali. */
const NOW = new Date('2026-12-10T14:00:00Z');

const level = (product: StockLevel['product'], over: Partial<StockLevel> = {}): StockLevel => ({
  product,
  unit: product === 'ELECTRICITY' ? 'KWH' : 'L',
  level: 500,
  counted_at: '2026-12-10T04:00:00Z',
  counted_quantity: 500,
  delivered_since_count: 0,
  sold_since_count: 0,
  last_delivery: null,
  ...over,
});
const tank = (product: TankLevel['product'], over: Partial<TankLevel> = {}): TankLevel => ({
  product,
  unit: 'L',
  level: 1980,
  last_reading: { quantity: 2000, occurred_at: '2026-12-10T04:00:00Z', source: 'shift_opening' },
  sold_since_reading: 20,
  delivered_since_reading: 0,
  restock: null,
  ...over,
});
const done: Restock = {
  id: 'r0',
  station_id: 's1',
  product: 'DIESEL',
  status: 'done',
  started_at: '2026-12-09T08:00:00Z',
  started_by_name: 'Claudine Mukamana',
  reading_before: 900,
  delivered_quantity: 5000,
  supplier: 'Kivu Fuels',
  reference: 'DN-12',
  reading_after: 5862,
  received: 4962,
  note_difference: -38,
  delivered_at: '2026-12-09T08:30:00Z',
  completed_at: '2026-12-09T08:45:00Z',
  cancelled_at: null,
  cancel_reason: null,
};

/** The API: stock levels, the tanks (or none, as before tanks), restocks and an empty history. */
function serve({ tanks, restocks = [] }: { tanks: TankLevel[] | null; restocks?: Restock[] }) {
  get.mockImplementation(async (url: string) => {
    if (url === '/stock/s1') return { data: { station_id: 's1', products: [level('GASOLINE'), level('DIESEL'), level('ELECTRICITY')] } };
    if (url === '/stock/s1/tank') {
      if (!tanks) throw new Error('Cannot GET /api/stock/s1/tank');
      return { data: { station_id: 's1', products: tanks } };
    }
    if (url === '/stock/s1/restocks') return { data: restocks };
    if (url === '/stock/s1/entries') return { data: { data: [], pagination: { page: 1, limit: 12, total: 0, total_pages: 0 } } };
    throw new Error(`Unexpected ${url}`);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  get.mockReset();
  post.mockReset();
  useAuthStore.setState({ user: { id: 'u1', email: 'm@x.test', name: 'Claudine Mukamana', role: 'MANAGER', companyId: 'co1' } } as never);
  useStationStore.setState({ currentStation: { id: 's1', name: 'Kigali Central' } as never });
});
afterEach(() => vi.useRealTimers());

describe('Stock page tanks', () => {
  it('shows fuel as tanks, electricity as stock, and the restock history', async () => {
    serve({ tanks: [tank('GASOLINE'), tank('DIESEL', { level: 862 })], restocks: [done] });
    render(<StockPage />);
    const gasoline = await screen.findByRole('article', { name: 'Gasoline tank' });
    expect(gasoline.textContent).toContain('1,980.0');
    expect(screen.getByRole('article', { name: 'Diesel tank' }).textContent).toContain('862.0');
    expect(screen.getByRole('article', { name: 'Electricity stock' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Gasoline stock' })).toBeNull();
    expect(await screen.findByText('38.0 L short of the note')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/stock/s1/restocks', { params: { status: 'all' } });
  });

  it('pauses gasoline for a restock and shows it paused', async () => {
    let tanks = [tank('GASOLINE'), tank('DIESEL')];
    serve({ tanks });
    render(<StockPage />);
    const gasoline = await screen.findByRole('article', { name: 'Gasoline tank' });
    await userEvent.click(within(gasoline).getByRole('button', { name: 'Pause for restock' }));
    await userEvent.type(screen.getByLabelText('Tank reading before the tanker, litres'), '1200');
    post.mockResolvedValueOnce({ data: { ...done, id: 'r1', product: 'GASOLINE', status: 'paused' } });
    tanks = [
      tank('GASOLINE', {
        restock: { id: 'r1', status: 'paused', started_at: '2026-12-10T12:05:00Z', reading_before: 1200, delivered_quantity: null },
      }),
      tank('DIESEL'),
    ];
    serve({ tanks });
    await userEvent.click(screen.getByRole('button', { name: 'Pause sales' }));
    expect(post).toHaveBeenCalledWith('/stock/restocks', { station_id: 's1', product: 'GASOLINE', reading_before: 1200 });
    expect(await screen.findByText('Gasoline sales are paused. Record the delivery when the tanker is done.')).toBeTruthy();
    expect(await screen.findByText('Gasoline sales paused for restock since 14:05')).toBeTruthy();
    // Diesel carries on.
    expect(within(screen.getByRole('article', { name: 'Diesel tank' })).getByRole('button', { name: 'Pause for restock' })).toBeTruthy();
  });

  it('keeps the restock actions from the platform admin', async () => {
    useAuthStore.setState({ user: { id: 'u0', email: 'a@x.test', name: 'Relai', role: 'SUPERADMIN' } } as never);
    serve({
      tanks: [
        tank('GASOLINE', {
          restock: { id: 'r1', status: 'awaiting_reading', started_at: '2026-12-10T12:05:00Z', reading_before: 1200, delivered_quantity: 8000 },
        }),
      ],
    });
    render(<StockPage />);
    const gasoline = await screen.findByRole('article', { name: 'Gasoline tank' });
    expect(within(gasoline).getByText('Waiting for the new reading from an attendant')).toBeTruthy();
    expect(within(gasoline).queryAllByRole('button')).toHaveLength(0);
  });

  it('falls back to the stock cards on an API without tanks', async () => {
    serve({ tanks: null });
    render(<StockPage />);
    expect(await screen.findByRole('article', { name: 'Gasoline stock' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Gasoline tank' })).toBeNull();
    expect(screen.queryByText('Restocks')).toBeNull();
  });
});
