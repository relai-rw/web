import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChargingSession } from '@/components/chargers/data';

const get = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const { AwaitingPaymentPanel, ChargingSection, UnpaidChargesPanel } = await import('./charging');

const NOW = Date.parse('2026-11-30T12:00:00Z');
const aline = { id: 'u1', name: 'Aline Uwase' };
const eric = { id: 'u2', name: 'Eric Mugisha' };
const manager = { id: 'm1', name: 'Grace Ineza' };

beforeEach(() => {
  get.mockReset();
});

const charge = (over: Partial<ChargingSession> = {}): ChargingSession => ({
  id: 'c1',
  ocpp_transaction_id: 1,
  charge_point_id: 'cp1',
  charger_name: 'Charger 1',
  connector_id: 1,
  pump_id: 'p5',
  pump_number: 5,
  station_id: 's1',
  product_type: 'EV_DC_FAST',
  unit_price: 450,
  id_tag: null,
  kwh: 23.4,
  amount: 10530,
  power_kw: null,
  soc_percent: null,
  started_at: '2026-11-30T09:00:00Z',
  stopped_at: '2026-11-30T10:00:00Z',
  stop_reason: 'EVDisconnected',
  received_late: false,
  status: 'awaiting_payment',
  claimed_by: null,
  claimed_at: null,
  shift_id: null,
  transaction_id: null,
  sale: null,
  unpaid_reason: null,
  void_reason: null,
  resolved_at: null,
  resolved_by: null,
  ...over,
});

const rowsOf = (table: HTMLElement) => within(table).getAllByRole('row').map((r) => r.textContent);

describe('charges waiting for payment', () => {
  it('lists them longest wait first, with who holds each, how long it has waited and a total', async () => {
    const onOpen = vi.fn();
    const recent = charge({ id: 'c1', connector_id: 2, stopped_at: '2026-11-30T11:30:00Z', claimed_by: aline, claimed_at: '2026-11-30T11:31:00Z' });
    const old = charge({ id: 'c2', started_at: '2026-11-30T06:00:00Z', stopped_at: '2026-11-30T06:58:00Z', kwh: 10, amount: 4500 });
    render(<AwaitingPaymentPanel sessions={[recent, old]} error={null} now={NOW} onRetry={vi.fn()} onOpen={onOpen} />);
    const table = screen.getByRole('table', { name: 'Charges waiting for payment, longest wait first' });
    expect(rowsOf(table)).toEqual([
      'ConnectorStartedStoppedEnergyAmount RWFTaken byWaiting',
      'Charger 1 · connector 130 Nov, 08:0030 Nov, 08:5810.00 kWh4,500Nobody5 hours 2 minutes',
      'Charger 1 · connector 230 Nov, 11:0030 Nov, 13:3023.40 kWh10,530Aline Uwase30 minutes',
      'Total · 2 charges33.40 kWh15,030',
    ]);
    expect(screen.getByText('Aline Uwase').getAttribute('title')).toBe('Taken 30 Nov 2026, 13:31:00, Kigali time');
    await userEvent.click(screen.getByRole('button', { name: 'Open the session on Charger 1 · connector 2, started 30 Nov, 11:00' }));
    expect(onOpen).toHaveBeenCalledWith(recent);
  });

  it('says when there are none, and when they could not be loaded', async () => {
    const { rerender } = render(<AwaitingPaymentPanel sessions={[]} error={null} now={NOW} onRetry={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByText('No charge from this day is waiting for payment.')).toBeTruthy();
    const onRetry = vi.fn();
    rerender(<AwaitingPaymentPanel sessions={null} error="Network Error" now={NOW} onRetry={onRetry} onOpen={vi.fn()} />);
    expect(screen.getByText('Charges waiting for payment could not be loaded.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('says when it shows only the latest 200', () => {
    const many = Array.from({ length: 200 }, (_, i) => charge({ id: `c${i}` }));
    render(<AwaitingPaymentPanel sessions={many} error={null} now={NOW} onRetry={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByText('Showing the latest 200 charges of the day.')).toBeTruthy();
  });
});

describe('charges not paid', () => {
  it('groups them per attendant with the reason, amount and a total per attendant and for the day', async () => {
    const onOpen = vi.fn();
    const a1 = charge({
      id: 'a1',
      status: 'unpaid',
      claimed_by: aline,
      resolved_by: aline,
      resolved_at: '2026-11-30T10:05:00Z',
      unpaid_reason: 'The driver left without paying',
      kwh: 12.5,
      amount: 5625,
    });
    const a2 = charge({
      id: 'a2',
      connector_id: 2,
      status: 'unpaid',
      claimed_by: aline,
      resolved_by: manager,
      resolved_at: '2026-11-30T11:00:00Z',
      unpaid_reason: 'MoMo failed twice',
      kwh: 2,
      amount: 900,
    });
    const e1 = charge({ id: 'e1', status: 'unpaid', claimed_by: eric, resolved_by: eric, unpaid_reason: 'Card refused', kwh: 20, amount: 9000 });
    render(<UnpaidChargesPanel sessions={[a1, a2, e1]} error={null} onRetry={vi.fn()} onOpen={onOpen} />);
    const table = screen.getByRole('table', { name: 'Charges not paid, by attendant' });
    expect(rowsOf(table)).toEqual([
      'ConnectorStartedEnergyAmount RWFReasonMarked by',
      'Eric Mugisha · 1 charge20.00 kWh9,000',
      'Charger 1 · connector 130 Nov, 11:0020.00 kWh9,000Card refusedEric Mugisha',
      'Aline Uwase · 2 charges14.50 kWh6,525',
      'Charger 1 · connector 130 Nov, 11:0012.50 kWh5,625The driver left without payingAline Uwase30 Nov, 12:05',
      'Charger 1 · connector 230 Nov, 11:002.00 kWh900MoMo failed twiceGrace Ineza30 Nov, 13:00',
      'Total not paid · 3 charges34.50 kWh15,525',
    ]);
    expect(within(table).getAllByRole('rowgroup').length).toBeGreaterThanOrEqual(4);
    await userEvent.click(screen.getByRole('button', { name: 'Open the session on Charger 1 · connector 2, started 30 Nov, 11:00' }));
    expect(onOpen).toHaveBeenCalledWith(a2);
  });

  it('says when there are none', () => {
    render(<UnpaidChargesPanel sessions={[]} error={null} onRetry={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByText('No charge from this day was marked not paid.')).toBeTruthy();
  });
});

describe('the charging section on the reconciliation page', () => {
  const respond = ({ chargers, awaiting, unpaid }: { chargers: unknown[]; awaiting: ChargingSession[]; unpaid: ChargingSession[] }) =>
    get.mockImplementation(async (url: string, config?: { params?: { status?: string } }) => {
      if (url === '/charge-points') return { data: chargers };
      if (url === '/charging-sessions') return { data: { data: config?.params?.status === 'unpaid' ? unpaid : awaiting } };
      if (url.startsWith('/charging-sessions/')) return { data: { ...awaiting[0], samples: [] } };
      return { data: [] };
    });

  it('stays hidden at a station with no chargers and no charges', async () => {
    respond({ chargers: [], awaiting: [], unpaid: [] });
    const { container } = render(<ChargingSection stationId="s1" date="2026-11-30" canManage />);
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(3));
    await new Promise((r) => setTimeout(r, 0));
    expect(container.textContent).toBe('');
  });

  it('reads the report day’s charges at the station, and opens one in its session view', async () => {
    respond({ chargers: [{ id: 'cp1', station_id: 's1', connectors: [] }], awaiting: [charge({ claimed_by: aline })], unpaid: [] });
    render(<ChargingSection stationId="s1" date="2026-11-30" canManage />);
    expect(await screen.findByText('Charges waiting for payment')).toBeTruthy();
    expect(await screen.findByText('No charge from this day was marked not paid.')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/charging-sessions', {
      params: { station_id: 's1', status: 'awaiting_payment', from: '2026-11-30T02:00:00+02:00', to: '2026-12-01T02:00:00+02:00', limit: 200 },
      headers: { 'x-no-cache': '1' },
    });
    expect(get).toHaveBeenCalledWith('/charging-sessions', {
      params: { station_id: 's1', status: 'unpaid', from: '2026-11-30T02:00:00+02:00', to: '2026-12-01T02:00:00+02:00', limit: 200 },
      headers: { 'x-no-cache': '1' },
    });
    await userEvent.click(await screen.findByRole('button', { name: /^Open the session on Charger 1 · connector 1/ }));
    expect(await screen.findByText('Session started 30 Nov 2026, 11:00:00, Kigali time')).toBeTruthy();
    // A manager can close it from here.
    expect(await screen.findByRole('region', { name: 'Close without payment' })).toBeTruthy();
  });

  it('counts charges by the report day, 02:00 to 02:00 Kigali time, like the pump report', async () => {
    // 01:30 on 30 Nov belongs to the report day of the 29th; 01:30 on 1 Dec to the 30th.
    const before = charge({ id: 'before', started_at: '2026-11-29T23:30:00Z', stopped_at: '2026-11-29T23:50:00Z' });
    const lateNight = charge({ id: 'late', started_at: '2026-11-30T23:30:00Z', stopped_at: '2026-11-30T23:55:00Z' });
    // The API filters started_at >= from and < to; this stands in for it.
    get.mockImplementation(async (url: string, config?: { params?: { status?: string; from: string; to: string } }) => {
      if (url === '/charge-points') return { data: [{ id: 'cp1', station_id: 's1', connectors: [] }] };
      const p = config!.params!;
      const inside = (s: ChargingSession) => Date.parse(s.started_at) >= Date.parse(p.from) && Date.parse(s.started_at) < Date.parse(p.to);
      return { data: { data: p.status === 'awaiting_payment' ? [before, lateNight].filter(inside) : [] } };
    });
    render(<ChargingSection stationId="s1" date="2026-11-30" canManage={false} />);
    expect(await screen.findByRole('button', { name: 'Open the session on Charger 1 · connector 1, started 1 Dec, 01:30' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open the session on Charger 1 · connector 1, started 30 Nov, 01:30' })).toBeNull();
    expect(get).toHaveBeenCalledWith('/charging-sessions', {
      params: { station_id: 's1', status: 'awaiting_payment', from: '2026-11-30T02:00:00+02:00', to: '2026-12-01T02:00:00+02:00', limit: 200 },
      headers: { 'x-no-cache': '1' },
    });
  });

  it('shows charges even when the station’s chargers could not be read', async () => {
    get.mockImplementation(async (url: string, config?: { params?: { status?: string } }) => {
      if (url === '/charge-points') throw new Error('Forbidden');
      return { data: { data: config?.params?.status === 'unpaid' ? [charge({ status: 'unpaid', claimed_by: aline, unpaid_reason: 'Left' })] : [] } };
    });
    render(<ChargingSection stationId="s1" date="2026-11-30" canManage={false} />);
    expect(await screen.findByText('Aline Uwase · 1 charge')).toBeTruthy();
    expect(screen.getByText('No charge from this day is waiting for payment.')).toBeTruthy();
  });
});
