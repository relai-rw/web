import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Point } from '@/components/pumps/data';
import type { ChargePoint } from './data';

const get = vi.fn();
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { useAuthStore } = await import('@/store/auth-store');
const { useStationStore } = await import('@/store/station-store');
const { default: PumpsPage } = await import('@/app/(dashboard)/pumps/page');

const point = (over: Partial<Point>): Point => ({
  id: 'p1',
  pump_number: 1,
  product_type: 'GASOLINE',
  product_types: ['GASOLINE', 'DIESEL'],
  unit: 'L',
  kind: 'pump',
  connector_type: null,
  power_kw: null,
  status: 'idle',
  in_open_shift: true,
  last_sale_at: null,
  today: { quantity: 0, revenue: 0, sales: 0 },
  last_reading: null,
  price_per_unit: 1633,
  maintenance: null,
  charge_point_id: null,
  ocpp_connector_id: null,
  ocpp_status: null,
  ...over,
});
const ev = (over: Partial<Point>) =>
  point({ kind: 'charger', product_type: 'EV_DC_FAST', product_types: ['EV_DC_FAST'], unit: 'KWH', connector_type: 'CCS', power_kw: 120, ...over });

const charger = (over: Partial<ChargePoint>): ChargePoint => ({
  id: 'cp1',
  station_id: 's1',
  name: 'Charger 1',
  ocpp_identity: 'KGL-01',
  status: 'active',
  vendor: null,
  model: null,
  serial_number: null,
  firmware_version: null,
  connected: true,
  connected_at: null,
  disconnected_at: null,
  last_seen_at: new Date().toISOString(),
  last_boot_at: null,
  configured_at: null,
  ocpp_status: 'Available',
  ocpp_error_code: null,
  created_at: '2026-11-29T10:00:00Z',
  connectors: [5, 6].map((n, i) => ({
    connector_id: i + 1,
    pump_id: `p${n}`,
    pump_number: n,
    product_type: 'EV_DC_FAST',
    connector_type: 'CCS',
    power_kw: 120,
    ocpp_status: i ? 'SuspendedEV' : 'Charging',
    ocpp_error_code: 'NoError',
    ocpp_status_at: null,
    live_status: 'charging' as const,
  })),
  ...over,
});

beforeEach(() => {
  get.mockReset();
  useStationStore.setState({
    currentStation: { id: 's1', companyId: 'c1', name: 'Kicukiro', location: '', isActive: true, createdAt: '', updatedAt: '' },
  });
  useAuthStore.setState({ user: { id: 'u1', role: 'MANAGER' } as never });
});

describe('the Pumps and chargers page', () => {
  it('shows a connected charger’s connectors inside its card, and hides retired chargers until asked', async () => {
    const live = [
      point({}),
      ev({ id: 'p4', pump_number: 4 }),
      ev({ id: 'p5', pump_number: 5, charge_point_id: 'cp1', ocpp_connector_id: 1 }),
      ev({ id: 'p6', pump_number: 6, charge_point_id: 'cp1', ocpp_connector_id: 2 }),
    ];
    get.mockImplementation(async (url: string) => {
      if (url === '/pumps/live') return { data: live };
      if (url === '/charge-points') return { data: [charger({}), charger({ id: 'cp0', name: 'Charger 0', status: 'retired', connectors: [] })] };
      if (url === '/issues') return { data: { data: [], counts: { open: 0, in_progress: 0, resolved: 0 } } };
      return { data: {} };
    });
    render(<PumpsPage />);

    const card = await screen.findByRole('article', { name: 'Charger 1' });
    expect(within(card).getByText('Online')).toBeTruthy();
    expect(within(card).getByText('Charging')).toBeTruthy();
    expect(within(card).getByText('Paused by the car')).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Pump 1' })).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Charger 4' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Charger 5' })).toBeNull();
    expect(screen.queryByRole('article', { name: 'Charger 6' })).toBeNull();
    expect(screen.getByText(/1 pump and 2 chargers/)).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/charge-points', { params: { station_id: 's1' }, headers: { 'x-no-cache': '1' } });

    expect(screen.queryByRole('article', { name: 'Charger 0' })).toBeNull();
    await userEvent.click(screen.getByRole('switch', { name: 'Show retired chargers (1)' }));
    expect(within(screen.getByRole('article', { name: 'Charger 0' })).getByText('Retired')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Connect a charger' }));
    expect(await screen.findAllByText('Connect a charger')).not.toHaveLength(0);
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Charger 2');
  });
});
