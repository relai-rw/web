import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChargeConnector, ChargePoint } from './data';

const get = vi.fn();
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/admin/chargers' }));

const { useAuthStore } = await import('@/store/auth-store');
const { default: AdminChargersPage } = await import('@/app/(admin)/admin/chargers/page');

const connector = (id: number, status: string): ChargeConnector => ({
  connector_id: id,
  pump_id: `p${id}`,
  pump_number: id + 4,
  product_type: 'EV_DC_FAST',
  connector_type: 'CCS',
  power_kw: 120,
  ocpp_status: status,
  ocpp_error_code: 'NoError',
  ocpp_status_at: null,
  live_status: 'available',
});

const charger = (over: Partial<ChargePoint>): ChargePoint => ({
  id: 'cp1',
  station_id: 's1',
  name: 'Charger 1',
  ocpp_identity: 'KGL-01',
  status: 'active',
  vendor: null,
  model: null,
  serial_number: null,
  firmware_version: '2.1.4',
  connected: true,
  connected_at: null,
  disconnected_at: null,
  last_seen_at: new Date(Date.now() - 2 * 60_000).toISOString(),
  last_boot_at: null,
  configured_at: null,
  ocpp_status: 'Available',
  ocpp_error_code: null,
  created_at: '2026-11-29T10:00:00Z',
  connectors: [connector(2, 'Faulted'), connector(1, 'Charging')],
  company_id: 'c1',
  company_name: 'City Gas Co',
  station_name: 'Kicukiro',
  ...over,
});

const list = [
  charger({}),
  charger({
    id: 'cp2',
    name: 'Charger 2',
    ocpp_identity: 'KGL-02',
    connected: false,
    last_seen_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
    firmware_version: null,
    connectors: [connector(1, 'Available')],
  }),
  charger({
    id: 'cp3',
    name: 'Old charger',
    ocpp_identity: 'MHZ-01',
    status: 'retired',
    connected: false,
    last_seen_at: null,
    company_id: 'c2',
    company_name: 'Muhazi Petroleum',
    station_name: 'Rwamagana',
    connectors: [],
  }),
];

beforeEach(() => {
  get.mockReset();
  useAuthStore.setState({ user: { id: 'u1', role: 'SUPERADMIN' } as never });
});

const rows = () => within(screen.getByRole('table', { name: 'Every charger, by company, station and name' })).getAllByRole('row').slice(1);

describe('the platform admin’s Chargers page', () => {
  it('lists every charger of every company with where it is, whether it is online, its firmware, connectors and status', async () => {
    get.mockResolvedValue({ data: list });
    render(<AdminChargersPage />);
    await screen.findByText('Old charger');
    expect(get).toHaveBeenCalledWith('/charge-points', { headers: { 'x-no-cache': '1' } });
    expect(screen.getByRole('heading', { name: '3 chargers' })).toBeTruthy();
    expect(screen.getByText('1 online · 1 offline · 1 retired · refreshes every 30 seconds')).toBeTruthy();

    const [first, second, third] = rows();
    expect(within(first).getByRole('rowheader').textContent).toBe('Charger 1KGL-01');
    expect(first.textContent).toContain('City Gas Co');
    expect(first.textContent).toContain('Kicukiro');
    expect(within(first).getByText('Online')).toBeTruthy();
    expect(first.textContent).toContain('Last seen 2 min ago');
    expect(first.textContent).toContain('2.1.4');
    expect(within(first).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Connector 1 · Charging', 'Connector 2 · Fault']);
    expect(within(first).getByText('Active')).toBeTruthy();

    expect(within(second).getByText('Offline')).toBeTruthy();
    expect(second.textContent).toContain('Last seen 3 hours ago');
    expect(second.textContent).toContain('Not reported');
    expect(second.textContent).toContain('1 connector');

    expect(third.textContent).toContain('Muhazi Petroleum');
    expect(third.textContent).toContain('Never connected');
    expect(third.textContent).toContain('0 connectors');
    expect(within(third).getByText('Retired')).toBeTruthy();
    expect(within(third).getByText('Offline')).toBeTruthy();
  });

  it('filters by company and by a search', async () => {
    get.mockResolvedValue({ data: list });
    render(<AdminChargersPage />);
    await screen.findByText('Old charger');

    await userEvent.click(screen.getByRole('combobox', { name: 'Company' }));
    const options = [...document.querySelectorAll('.ant-select-item-option')].map((o) => o.textContent);
    expect(options).toEqual(['City Gas Co', 'Muhazi Petroleum']);
    await userEvent.click(await screen.findByTitle('Muhazi Petroleum'));
    expect(rows().map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['Old chargerMHZ-01']);
    expect(screen.getByRole('heading', { name: '1 charger' })).toBeTruthy();

    await userEvent.type(screen.getByRole('textbox', { name: 'Search chargers' }), 'kgl');
    expect(screen.getByText('No charger matches.')).toBeTruthy();
  });

  it('searches by charger, ID, station or company', async () => {
    get.mockResolvedValue({ data: list });
    render(<AdminChargersPage />);
    await screen.findByText('Old charger');
    await userEvent.type(screen.getByRole('textbox', { name: 'Search chargers' }), 'kgl-02');
    expect(rows().map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['Charger 2KGL-02']);
    await userEvent.clear(screen.getByRole('textbox', { name: 'Search chargers' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Search chargers' }), 'rwamagana');
    expect(rows()).toHaveLength(1);
  });

  it('says when there are none, and when they could not be loaded', async () => {
    get.mockResolvedValue({ data: [] });
    const { unmount } = render(<AdminChargersPage />);
    expect(await screen.findByText('No charger has been added yet.')).toBeTruthy();
    unmount();
    get.mockRejectedValue(new Error('station_id is required'));
    render(<AdminChargersPage />);
    expect(await screen.findByText('Chargers could not be loaded.')).toBeTruthy();
  });

  it('asks for nothing for anyone but the platform admin', async () => {
    useAuthStore.setState({ user: { id: 'u2', role: 'ADMIN' } as never });
    get.mockResolvedValue({ data: list });
    render(<AdminChargersPage />);
    await new Promise((r) => setTimeout(r, 0));
    expect(get).not.toHaveBeenCalled();
  });
});
