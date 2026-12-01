import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EnergyCheck, EnergyConnector, EnergyFigures } from '@/components/chargers/data';

const get = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const { energyPlace, energyReasons, getEnergyCheck, signedKwh } = await import('@/components/chargers/data');
const { ChargingSection, EnergyCheckPanel } = await import('./charging');

beforeEach(() => {
  get.mockReset();
});

const figures = (over: Partial<EnergyFigures> = {}): EnergyFigures => ({
  delivered_kwh: 0,
  sold_kwh: 0,
  paid_kwh: 0,
  typed_kwh: 0,
  waiting_kwh: 0,
  unpaid_kwh: 0,
  difference_kwh: 0,
  sessions: 0,
  sales: 0,
  ...over,
});

const connector = (over: Partial<EnergyConnector> = {}): EnergyConnector => ({
  pump_id: 'p5',
  pump_number: 5,
  charger_name: 'Charger 1',
  connector_id: 1,
  ...figures(),
  ...over,
});

const one = connector({
  delivered_kwh: 56.2,
  sold_kwh: 50,
  paid_kwh: 50,
  waiting_kwh: 4.2,
  unpaid_kwh: 2,
  difference_kwh: 6.2,
  sessions: 4,
  sales: 2,
});
const two = connector({
  pump_id: 'p6',
  pump_number: 6,
  connector_id: 2,
  delivered_kwh: 30,
  sold_kwh: 30,
  paid_kwh: 30,
  difference_kwh: 0,
  sessions: 1,
  sales: 1,
});
const check = (connectors: EnergyConnector[], totals: Partial<EnergyFigures>): EnergyCheck => ({
  date: '2026-11-30',
  from: '2026-11-30T00:00:00.000Z',
  to: '2026-12-01T00:00:00.000Z',
  station_id: 's1',
  totals: figures(totals),
  connectors,
});

const rowsOf = (table: HTMLElement) => within(table).getAllByRole('row').map((r) => r.textContent);

describe('delivered and sold in words', () => {
  it('explains a difference by what is still waiting, not paid and typed by hand', () => {
    expect(energyReasons({ difference_kwh: 6.2, waiting_kwh: 4.2, unpaid_kwh: 2, typed_kwh: 0 })).toEqual([
      '4.20 kWh still waiting for payment',
      '2.00 kWh not paid',
    ]);
    // Typed by hand: sold with no charge, so more sold than delivered.
    expect(energyReasons({ difference_kwh: -1.5, waiting_kwh: 0, unpaid_kwh: 0, typed_kwh: 1.5 })).toEqual(['1.50 kWh typed by hand']);
    expect(energyReasons({ difference_kwh: 0, waiting_kwh: 0, unpaid_kwh: 0, typed_kwh: 0 })).toEqual([]);
  });

  it('says how much is left unexplained', () => {
    expect(energyReasons({ difference_kwh: 3, waiting_kwh: 1, unpaid_kwh: 0, typed_kwh: 0 })).toEqual([
      '1.00 kWh still waiting for payment',
      '2.00 kWh not explained',
    ]);
    expect(energyReasons({ difference_kwh: -0.5, waiting_kwh: 0, unpaid_kwh: 0, typed_kwh: 0 })).toEqual(['0.50 kWh not explained']);
  });

  it('signs the difference, and names the connector', () => {
    expect(signedKwh(4.2)).toBe('+4.20 kWh');
    expect(signedKwh(-2)).toBe('−2.00 kWh');
    expect(signedKwh(0)).toBe('0.00 kWh');
    expect(signedKwh(0.001)).toBe('0.00 kWh');
    expect(energyPlace({ charger_name: 'Charger 1', connector_id: 2, pump_number: 6 })).toBe('Charger 1 · connector 2');
    expect(energyPlace({ charger_name: null, connector_id: 2, pump_number: 6 })).toBe('Charger · connector 2');
    expect(energyPlace({ charger_name: null, connector_id: null, pump_number: 6 })).toBe('Number 6');
  });

  it('asks for the station and the report day, past the GET cache', async () => {
    get.mockResolvedValue({ data: check([one], { delivered_kwh: 56.2 }) });
    const r = await getEnergyCheck('s1', '2026-11-30');
    expect(get).toHaveBeenCalledWith('/charging-sessions/energy-check', {
      params: { station_id: 's1', date: '2026-11-30' },
      headers: { 'x-no-cache': '1' },
    });
    expect(r.connectors).toHaveLength(1);
    expect(r.totals.delivered_kwh).toBe(56.2);
  });
});

describe('the delivered and sold panel', () => {
  it('lists each connector with delivered, sold and the difference, explained, and a total', () => {
    render(
      <EnergyCheckPanel
        check={check([one, two], {
          delivered_kwh: 86.2,
          sold_kwh: 80,
          paid_kwh: 80,
          waiting_kwh: 4.2,
          unpaid_kwh: 2,
          difference_kwh: 6.2,
          sessions: 5,
          sales: 3,
        })}
        error={null}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Chargers: delivered and sold' })).toBeTruthy();
    const table = screen.getByRole('table', { name: 'kWh delivered by the chargers and sold, per connector' });
    expect(rowsOf(table)).toEqual([
      'ConnectorDeliveredSoldDifferenceWhy',
      'Charger 1 · connector 1Number 5 · 4 charges · 2 sales56.20 kWh50.00 kWh+6.20 kWh4.20 kWh still waiting for payment · 2.00 kWh not paid',
      'Charger 1 · connector 2Number 6 · 1 charge · 1 sale30.00 kWh30.00 kWh0.00 kWh—',
      'Total5 charges · 3 sales86.20 kWh80.00 kWh+6.20 kWh4.20 kWh still waiting for payment · 2.00 kWh not paid',
    ]);
  });

  it('highlights a difference only when it is not zero', () => {
    const typed = connector({ pump_id: 'p7', pump_number: 7, connector_id: 3, delivered_kwh: 10, sold_kwh: 11.5, typed_kwh: 1.5, difference_kwh: -1.5 });
    render(<EnergyCheckPanel check={check([one, two, typed], { difference_kwh: 4.7 })} error={null} onRetry={vi.fn()} />);
    expect(screen.getByText('+6.20 kWh', { selector: 'tbody td' }).className).toContain('bg-warning-tint');
    expect(screen.getByText('0.00 kWh', { selector: 'tbody td' }).className).not.toContain('bg-warning-tint');
    const minus = screen.getByText('−1.50 kWh');
    expect(minus.className).toContain('bg-warning-tint');
    expect(minus.className).toContain('text-warning');
    expect(screen.getByText('1.50 kWh typed by hand')).toBeTruthy();
    expect(screen.getByText('+4.70 kWh').className).toContain('bg-warning-tint');
  });

  it('says when there was nothing that day, and when it could not be loaded', async () => {
    const { rerender } = render(<EnergyCheckPanel check={check([], {})} error={null} onRetry={vi.fn()} />);
    expect(screen.getByText('No charge started and no charger sale was made this day.')).toBeTruthy();
    const onRetry = vi.fn();
    rerender(<EnergyCheckPanel check={null} error="Network Error" onRetry={onRetry} />);
    expect(screen.getByText('Delivered and sold could not be loaded.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('delivered and sold on the reconciliation page', () => {
  it('reads the page’s day at a station with chargers, beside the other charging panels', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/charge-points') return { data: [{ id: 'cp1', station_id: 's1', connectors: [] }] };
      if (url === '/charging-sessions/energy-check') return { data: check([one], { delivered_kwh: 56.2, sold_kwh: 50, waiting_kwh: 4.2, unpaid_kwh: 2, difference_kwh: 6.2 }) };
      return { data: { data: [] } };
    });
    render(<ChargingSection stationId="s1" date="2026-11-29" canManage />);
    expect(await screen.findByText('Charger 1 · connector 1')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/charging-sessions/energy-check', {
      params: { station_id: 's1', date: '2026-11-29' },
      headers: { 'x-no-cache': '1' },
    });
    const headings = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(headings).toEqual(['Chargers: delivered and sold', 'Charges waiting for payment', 'Charges not paid']);
  });

  it('does not ask at a station without chargers', async () => {
    get.mockImplementation(async (url: string) => (url === '/charge-points' ? { data: [] } : { data: { data: [] } }));
    const { container } = render(<ChargingSection stationId="s1" date="2026-11-30" canManage />);
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(3));
    await new Promise((r) => setTimeout(r, 0));
    expect(get).not.toHaveBeenCalledWith('/charging-sessions/energy-check', expect.anything());
    expect(container.textContent).toBe('');
  });
});
