import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChargePoint, ChargingSession, SessionDetail, SessionSample } from './data';

const get = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const {
  chartPoints,
  chartSummary,
  durationWords,
  elapsedText,
  finishedText,
  getSession,
  getSessions,
  kigaliClock,
  kwText,
  kwhText,
  liveFigures,
  pricePerKwh,
  rwfText,
  sessionPollMs,
  sessionStatusOf,
  sessionViewPollMs,
  sessionWhen,
  startedFromText,
  stopReasonText,
  thinRows,
  voltText,
  ampText,
} = await import('./data');
const { ChargerCard, ChargerPanel } = await import('./views');
const { SessionPanel } = await import('./sessions');

const NOW = Date.parse('2026-11-30T08:42:00Z');

beforeEach(() => {
  get.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Only the clock and the polling timers: promises and the drawer's animations stay real. */
const fakeClock = () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(NOW);
};

const session = (over: Partial<ChargingSession> = {}): ChargingSession => ({
  id: 'ses1',
  ocpp_transaction_id: 4521,
  charge_point_id: 'cp1',
  charger_name: 'Charger 1',
  connector_id: 1,
  pump_id: 'p5',
  pump_number: 5,
  station_id: 's1',
  product_type: 'EV_DC_FAST',
  unit_price: 450,
  id_tag: null,
  kwh: 12.34,
  amount: 5553,
  power_kw: 48.2,
  soc_percent: 64,
  started_at: '2026-11-30T08:00:00Z',
  stopped_at: null,
  stop_reason: null,
  received_late: false,
  status: 'charging',
  claimed_by: null,
  transaction_id: null,
  unpaid_reason: null,
  ...over,
});

const finished = (over: Partial<ChargingSession> = {}) =>
  session({
    id: 'ses2',
    connector_id: 2,
    pump_id: 'p6',
    pump_number: 6,
    kwh: 23.4,
    amount: 10530,
    power_kw: null,
    soc_percent: null,
    started_at: '2026-11-30T07:20:00Z',
    stopped_at: '2026-11-30T08:30:00Z',
    stop_reason: 'EVDisconnected',
    status: 'awaiting_payment',
    ...over,
  });

const samples: SessionSample[] = [
  { at: '2026-11-30T08:00:15Z', kwh: 0.1, power_kw: 20.5, soc_percent: 22 },
  { at: '2026-11-30T08:00:30Z', kwh: 0.4, power_kw: 118.4, soc_percent: 23 },
  { at: '2026-11-30T08:00:45Z', kwh: 0.9, power_kw: 96, soc_percent: 25 },
];

const charger = (connectors: Array<Partial<ChargePoint['connectors'][number]>> = [], over: Partial<ChargePoint> = {}): ChargePoint => ({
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
  connected_at: '2026-11-30T06:00:00Z',
  disconnected_at: null,
  last_seen_at: '2026-11-30T08:41:00Z',
  last_boot_at: null,
  configured_at: null,
  ocpp_status: 'Available',
  ocpp_error_code: 'NoError',
  created_at: '2026-11-29T10:00:00Z',
  connectors: connectors.map((c, i) => ({
    connector_id: i + 1,
    pump_id: `p${i + 5}`,
    pump_number: i + 5,
    product_type: 'EV_DC_FAST',
    connector_type: 'CCS',
    power_kw: 120,
    ocpp_status: 'Available',
    ocpp_error_code: 'NoError',
    ocpp_status_at: null,
    live_status: 'available' as const,
    session: null,
    ...c,
  })),
  ...over,
});

describe('session words', () => {
  it('says each status in words, with a tone and an icon', () => {
    expect(sessionStatusOf('charging')).toMatchObject({ label: 'Charging', tone: 'info' });
    expect(sessionStatusOf('awaiting_payment')).toMatchObject({ label: 'Waiting for payment', tone: 'warning' });
    expect(sessionStatusOf('paid')).toMatchObject({ label: 'Paid', tone: 'success' });
    expect(sessionStatusOf('unpaid')).toMatchObject({ label: 'Not paid', tone: 'danger' });
    expect(sessionStatusOf('void')).toMatchObject({ label: 'Cancelled', tone: 'neutral' });
    expect(sessionStatusOf('something_new')).toMatchObject({ label: 'something_new', tone: 'neutral' });
    expect(sessionStatusOf('paid').icon).toBeTruthy();
  });

  it('says why a charge stopped in plain words', () => {
    expect(stopReasonText('EVDisconnected')).toBe('The car was unplugged');
    expect(stopReasonText('Local')).toBe('Stopped at the charger');
    expect(stopReasonText('Remote')).toBe('Stopped from Relai');
    expect(stopReasonText('EmergencyStop')).toBe('The emergency stop was pressed');
    expect(stopReasonText('PowerLoss')).toBe('The charger lost power');
    expect(stopReasonText('SoftReset')).toBe('The charger restarted (soft)');
    // OCPP 1.6: a charger leaves the reason out only when stopped at the charger.
    expect(stopReasonText(null)).toBe('Stopped at the charger');
    expect(stopReasonText('VendorThing')).toBe('VendorThing');
  });

  it('gives how long in hours and minutes, and in words', () => {
    expect(elapsedText('2026-11-30T08:42:00Z', null, NOW)).toBe('0:00');
    expect(elapsedText('2026-11-30T08:35:00Z', null, NOW)).toBe('0:07');
    expect(elapsedText('2026-11-30T07:00:00Z', null, NOW)).toBe('1:42');
    expect(elapsedText('2026-11-29T06:37:00Z', null, NOW)).toBe('26:05');
    expect(elapsedText('2026-11-30T07:20:00Z', '2026-11-30T08:30:00Z', NOW)).toBe('1:10');
    expect(elapsedText('2026-11-30T08:50:00Z', null, NOW)).toBe('0:00');
    expect(durationWords('2026-11-30T08:41:30Z', null, NOW)).toBe('less than a minute');
    expect(durationWords('2026-11-30T08:41:00Z', null, NOW)).toBe('1 minute');
    expect(durationWords('2026-11-30T07:00:00Z', null, NOW)).toBe('1 hour 42 minutes');
    expect(durationWords('2026-11-30T06:42:00Z', null, NOW)).toBe('2 hours');
  });

  it('formats the figures: kWh with 2 decimals, whole RWF, kW with 1 decimal', () => {
    expect(kwhText(23.4)).toBe('23.40 kWh');
    expect(kwhText(1234.5)).toBe('1,234.50 kWh');
    expect(rwfText(10530)).toBe('RWF 10,530');
    expect(rwfText(10530.4)).toBe('RWF 10,530');
    expect(kwText(48.2)).toBe('48.2 kW');
    expect(kwText(120)).toBe('120.0 kW');
    expect(pricePerKwh(450)).toBe('RWF 450 per kWh');
    expect(finishedText({ amount: 10530 })).toBe('Finished · collect RWF 10,530');
  });

  it('lists a charge’s live figures, with the battery only when reported', () => {
    expect(liveFigures(session(), NOW)).toEqual([
      { label: 'Energy', value: '12.34 kWh' },
      { label: 'Amount', value: 'RWF 5,553' },
      { label: 'Power', value: '48.2 kW' },
      { label: 'Battery', value: '64%' },
      { label: 'Charging for', value: '0:42', spoken: '42 minutes' },
    ]);
    expect(liveFigures(session({ soc_percent: null, power_kw: null }), NOW).map((f) => [f.label, f.value])).toEqual([
      ['Energy', '12.34 kWh'],
      ['Amount', 'RWF 5,553'],
      ['Power', 'No reading'],
      ['Charging for', '0:42'],
    ]);
  });

  it('adds voltage and current when the charger reports them, as its screen does', () => {
    expect(liveFigures(session({ voltage_v: 358.08, current_a: 36 }), NOW).map((f) => [f.label, f.value])).toEqual([
      ['Energy', '12.34 kWh'],
      ['Amount', 'RWF 5,553'],
      ['Power', '48.2 kW'],
      ['Battery', '64%'],
      ['Voltage', '358.1 V'],
      ['Current', '36.0 A'],
      ['Charging for', '0:42'],
    ]);
  });

  it('says where a charge was started: at the charger, or from the app', () => {
    expect(startedFromText({ started_from_app: false })).toBe('The charger');
    expect(startedFromText({ started_from_app: true })).toBe('The Relai app');
    // An API from before started_from_app: a charge started at the charger, as all were then.
    expect(startedFromText({})).toBe('The charger');
    expect(voltText(1234.56)).toBe('1,234.6 V');
    expect(ampText(0)).toBe('0.0 A');
  });

  it('gives times in Kigali', () => {
    expect(sessionWhen('2026-11-30T08:02:00Z')).toBe('30 Nov, 10:02');
    expect(sessionWhen('2026-11-29T22:30:00Z')).toBe('30 Nov, 00:30');
    expect(kigaliClock('2026-11-30T08:02:15Z')).toBe('10:02');
    expect(kigaliClock(Date.parse('2026-11-30T08:02:15Z'), true)).toBe('10:02:15');
  });
});

describe('polling', () => {
  it('without live updates, refreshes every 3 seconds while a connector charges or waits for payment, every 5 otherwise', () => {
    expect(sessionPollMs([charger([{}, {}])])).toBe(5_000);
    expect(sessionPollMs([charger([{ session: session() }])])).toBe(3_000);
    expect(sessionPollMs([charger([{}]), charger([{ session: finished() }])])).toBe(3_000);
    expect(sessionPollMs([charger([{ session: finished({ status: 'paid' }) }])])).toBe(5_000);
    expect(sessionPollMs([charger([{ session: undefined }])])).toBe(5_000);
    expect(sessionPollMs([])).toBe(5_000);
  });

  it('with live updates, refreshes every 30 seconds as a safety net', () => {
    expect(sessionPollMs([charger([{ session: session() }])], true)).toBe(30_000);
    expect(sessionPollMs([charger([{}, {}])], true)).toBe(30_000);
  });

  it('refreshes an open session view while it charges or waits for payment, and not after', () => {
    expect(sessionViewPollMs('charging')).toBe(3_000);
    expect(sessionViewPollMs('awaiting_payment')).toBe(3_000);
    expect(sessionViewPollMs('charging', true)).toBe(30_000);
    expect(sessionViewPollMs('paid')).toBeNull();
    expect(sessionViewPollMs('paid', true)).toBeNull();
    expect(sessionViewPollMs('unpaid')).toBeNull();
    expect(sessionViewPollMs('void')).toBeNull();
  });

  it('reads sessions past the GET cache', async () => {
    get.mockResolvedValue({ data: { data: [session()] } });
    expect(await getSessions('s1', 'cp1')).toEqual([session()]);
    expect(get).toHaveBeenCalledWith('/charging-sessions', {
      params: { station_id: 's1', charge_point_id: 'cp1', status: 'all', limit: 50 },
      headers: { 'x-no-cache': '1' },
    });
    get.mockResolvedValue({ data: { ...session(), samples } });
    expect((await getSession('ses1')).samples).toHaveLength(3);
    expect(get).toHaveBeenLastCalledWith('/charging-sessions/ses1', { headers: { 'x-no-cache': '1' } });
  });
});

describe('the session chart', () => {
  it('plots the readings oldest first, leaving out any it cannot place', () => {
    const points = chartPoints([samples[2], { at: 'nonsense', kwh: 1, power_kw: 1, soc_percent: null }, samples[0], { at: '2026-11-30T08:01:00Z', kwh: null, power_kw: null, soc_percent: 30 }, samples[1]]);
    expect(points.map((p) => p.kwh)).toEqual([0.1, 0.4, 0.9]);
    expect(points[1]).toEqual({ at: Date.parse('2026-11-30T08:00:30Z'), kwh: 0.4, kw: 118.4, soc: 23, volts: null, amps: null });
    expect(chartPoints([{ ...samples[0], voltage_v: 358.08, current_a: 36 }])[0]).toMatchObject({ volts: 358.08, amps: 36 });
    expect(chartPoints(undefined)).toEqual([]);
  });

  it('keeps at most so many rows, first and last always', () => {
    const rows = Array.from({ length: 200 }, (_, i) => i);
    const thin = thinRows(rows, 60);
    expect(thin).toHaveLength(60);
    expect(thin[0]).toBe(0);
    expect(thin[59]).toBe(199);
    expect(thinRows([1, 2, 3], 60)).toEqual([1, 2, 3]);
  });

  it('sums the chart up in a sentence', () => {
    const points = chartPoints(samples);
    expect(chartSummary(session(), points, NOW)).toBe(
      '12.34 kWh so far in 42 minutes, since 10:00. Power is 48.2 kW now; it has peaked at 118.4 kW. The battery went from 22% to 25%.',
    );
    expect(chartSummary(finished(), chartPoints(samples.map((x) => ({ ...x, soc_percent: null }))), NOW)).toBe(
      '23.40 kWh in 1 hour 10 minutes, from 09:20 to 10:30. Power peaked at 118.4 kW.',
    );
    expect(chartSummary(session(), [], NOW)).toBe('No meter readings yet. The charger sends one every 10 to 15 seconds.');
    expect(chartSummary(finished(), [], NOW)).toBe('The charger sent no meter readings for this session.');
  });
});

describe('a charge on the charger card', () => {
  const card = (cp: ChargePoint) =>
    render(
      <ChargerCard
        group={{ charger: cp, rows: new Map() }}
        now={NOW}
        canManage
        onOpen={vi.fn()}
        onReport={vi.fn()}
        onStart={vi.fn()}
        onEnd={vi.fn()}
        onLog={vi.fn()}
      />,
    );

  it('shows a charge’s live figures, and the time charging counts up between polls', () => {
    fakeClock();
    card(charger([{ ocpp_status: 'Charging', live_status: 'charging', session: session() }, {}]));
    const items = within(screen.getByRole('list', { name: 'Connectors of Charger 1' })).getAllByRole('listitem');
    const figures = within(items[0]).getByLabelText('This charge so far');
    const pairs = within(figures)
      .getAllByRole('term')
      .map((t) => `${t.textContent}=${t.nextElementSibling?.textContent}`);
    expect(pairs).toEqual(['Energy=12.34 kWh', 'Amount=RWF 5,553', 'Power=48.2 kW', 'Battery=64%', 'Charging for=0:4242 minutes']);
    expect(within(items[0]).getByText('0:42').getAttribute('aria-hidden')).toBe('true');
    expect(within(items[1]).queryByLabelText('This charge so far')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(within(items[0]).getByText('0:43')).toBeTruthy();
    expect(within(items[0]).getByText('43 minutes')).toBeTruthy();
  });

  it('leaves the battery out when the charger does not report it', () => {
    fakeClock();
    card(charger([{ ocpp_status: 'Charging', session: session({ soc_percent: null }) }]));
    expect(screen.queryByText('Battery')).toBeNull();
    expect(screen.getByText('48.2 kW')).toBeTruthy();
  });

  it('shows a finished charge waiting for payment, on a connector that is available again', () => {
    card(charger([{}, { ocpp_status: 'Available', session: finished() }]));
    const items = within(screen.getByRole('list', { name: 'Connectors of Charger 1' })).getAllByRole('listitem');
    expect(items[1].textContent).toContain('Available');
    const badge = within(items[1]).getByText('Finished · collect RWF 10,530');
    expect(badge.querySelector('svg[aria-hidden]')).toBeTruthy();
    expect(items[1].textContent).toContain('23.40 kWh');
    expect(within(items[1]).queryByText('Energy')).toBeNull();
    expect(items[0].textContent).not.toContain('Finished');
  });

  it('shows no charge on a retired charger', () => {
    card(charger([{ session: finished() }], { status: 'retired' }));
    expect(screen.queryByText(/Finished/)).toBeNull();
  });
});

describe('a charger’s sessions', () => {
  const list = [
    session(),
    finished({ received_late: true }),
    session({ id: 'ses3', started_at: '2026-11-29T15:05:00Z', stopped_at: '2026-11-29T15:50:00Z', kwh: 30, amount: 13500, status: 'paid' }),
    session({ id: 'ses4', started_at: '2026-11-29T12:00:00Z', stopped_at: '2026-11-29T12:20:00Z', kwh: 8.15, amount: 3668, status: 'unpaid' }),
    session({ id: 'ses5', started_at: '2026-11-29T09:00:00Z', stopped_at: '2026-11-29T09:01:00Z', kwh: 0, amount: 0, status: 'void' }),
  ];
  const detail: SessionDetail = { ...finished({ received_late: true }), samples };

  const respond = (sessions: ChargingSession[]) =>
    get.mockImplementation(async (url: string) => {
      if (url === '/charging-sessions') return { data: { data: sessions } };
      if (url === '/charging-sessions/ses2') return { data: detail };
      return { data: [] };
    });

  const panel = (cp: ChargePoint) =>
    render(<ChargerPanel charger={cp} rows={new Map()} now={NOW} canManage={false} onClose={vi.fn()} onChanged={vi.fn()} onRetired={vi.fn()} />);

  it('lists them newest first, with the status in words and a note when received late', async () => {
    respond(list);
    panel(charger([{ ocpp_status: 'Charging', session: session() }, { session: finished() }]));
    const table = await screen.findByRole('table', { name: 'Charging sessions on Charger 1, newest first' });
    const rows = within(table).getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual([
      'StartedConnectorEnergyAmountStatus',
      '30 Nov, 10:00112.34 kWhRWF 5,553Charging',
      '30 Nov, 09:20Received late223.40 kWhRWF 10,530Waiting for payment',
      '29 Nov, 17:05130.00 kWhRWF 13,500Paid',
      '29 Nov, 14:0018.15 kWhRWF 3,668Not paid',
      '29 Nov, 11:0010.00 kWhRWF 0Cancelled',
    ]);
    expect(get).toHaveBeenCalledWith('/charging-sessions', {
      params: { station_id: 's1', charge_point_id: 'cp1', status: 'all', limit: 50 },
      headers: { 'x-no-cache': '1' },
    });
    expect(screen.getByText('Latest 50 · Kigali time · refreshes every 3 seconds')).toBeTruthy();
    // The connectors in the panel show the charge too.
    expect(screen.getByText('Finished · collect RWF 10,530')).toBeTruthy();
  });

  it('without live updates, refreshes every 5 seconds while nothing is charging, and says when there are none', async () => {
    respond([]);
    panel(charger([{}, {}]));
    expect(await screen.findByText('No charging sessions yet. They show here once a car charges.')).toBeTruthy();
    expect(screen.getByText('Latest 50 · Kigali time · refreshes every 5 seconds')).toBeTruthy();
  });

  it('opens a session with its figures, a chart summary and a table of its readings', async () => {
    respond(list);
    panel(charger([{}, { session: finished() }]));
    await userEvent.click(await screen.findByRole('button', { name: 'Open session started 30 Nov, 09:20' }));

    expect(await screen.findByText('Charger 1 · connector 2')).toBeTruthy();
    expect(screen.getByText('Session started 30 Nov 2026, 09:20:00, Kigali time')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/charging-sessions/ses2', { headers: { 'x-no-cache': '1' } });
    expect(screen.getByText('The charger sent this charge long after it happened, for example after being offline. The times are the charger’s own.', { exact: false })).toBeTruthy();

    const facts = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(facts('Started')).toBe('30 Nov 2026, 09:20:00');
    expect(facts('Stopped')).toBe('30 Nov 2026, 10:30:00');
    expect(facts('Duration')).toBe('1:101 hour 10 minutes');
    expect(facts('Stop reason')).toBe('The car was unplugged');
    expect(facts('Price per kWh')).toBe('RWF 450 per kWh');
    expect(facts('Energy')).toBe('23.40 kWh');
    expect(facts('Amount')).toBe('RWF 10,530');

    expect(await screen.findByText('23.40 kWh in 1 hour 10 minutes, from 09:20 to 10:30. Power peaked at 118.4 kW. The battery went from 22% to 25%.')).toBeTruthy();
    const readings = screen.getByRole('table', { name: 'Meter readings, oldest first' });
    expect(within(readings).getAllByRole('row').map((r) => r.textContent)).toEqual([
      'TimeEnergy so farPowerBattery',
      '10:00:150.10 kWh20.5 kW22%',
      '10:00:300.40 kWh118.4 kW23%',
      '10:00:450.90 kWh96.0 kW25%',
    ]);
  });
});

describe('the session view', () => {
  it('without live updates, refreshes every 3 seconds while it charges', async () => {
    fakeClock();
    get.mockResolvedValue({ data: { ...session(), samples } });
    render(<SessionPanel session={session()} onClose={vi.fn()} />);
    await act(async () => {});
    expect(get).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Refreshes every 3 seconds')).toBeTruthy();
    expect(screen.getByText('12.34 kWh so far in 42 minutes, since 10:00. Power is 48.2 kW now; it has peaked at 118.4 kW. The battery went from 22% to 25%.')).toBeTruthy();
    const facts = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(facts('Stopped')).toBe('Still charging');
    expect(facts('Stop reason')).toBe('Still charging');
    expect(facts('Amount so far')).toBe('RWF 5,553');
    expect(facts('Power now')).toBe('48.2 kW');
    expect(facts('Battery')).toBe('64%');
    expect(facts('Started from')).toBe('The charger');
    // No voltage or current from this charger: nothing said about them.
    expect(screen.queryByText('Voltage now', { selector: 'dt' })).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    expect(get).toHaveBeenCalledTimes(2);
    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    expect(get).toHaveBeenCalledTimes(3);
    expect(get).toHaveBeenLastCalledWith('/charging-sessions/ses1', { headers: { 'x-no-cache': '1' } });
  });

  it('shows the voltage and current of a charge in progress, as the charger screen does', async () => {
    fakeClock();
    const s = session({ voltage_v: 358.08, current_a: 36, id_tag: '00000036086580', started_from_app: false });
    get.mockResolvedValue({ data: { ...s, samples: samples.map((x) => ({ ...x, voltage_v: 358.08, current_a: 36 })) } });
    render(<SessionPanel session={s} onClose={vi.fn()} />);
    await act(async () => {});
    const facts = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(facts('Voltage now')).toBe('358.1 V');
    expect(facts('Current now')).toBe('36.0 A');
    expect(facts('Started from')).toBe('The charger');
    // The charger's card number means nothing while charges are started by hand.
    expect(screen.queryByText(/00000036086580/)).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Voltage' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Current' })).toBeTruthy();
  });

  it('loads a closed session once', async () => {
    fakeClock();
    const paid = finished({ status: 'paid' });
    get.mockResolvedValue({ data: { ...paid, samples: [] } });
    render(<SessionPanel session={paid} onClose={vi.fn()} />);
    await act(async () => {});
    expect(screen.getByText('The charger sent no meter readings for this session.')).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(get).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Refreshes every 5 seconds')).toBeNull();
  });
});
