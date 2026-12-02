import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Point } from '@/components/pumps/data';
import type { ChargePoint, ChargerDraft, OcppMessage } from './data';

const get = vi.fn();
const post = vi.fn();
const patch = vi.fn();
const del = vi.fn();
vi.mock('@/lib/api', () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
    patch: (...a: unknown[]) => patch(...a),
    delete: (...a: unknown[]) => del(...a),
  },
}));

const {
  ago,
  checkCharger,
  checkIdentity,
  commandFailure,
  configurationOf,
  connectorLine,
  connectorLook,
  firstConnectors,
  getChargePoints,
  getMessages,
  groupConnectors,
  kigaliExact,
  logTime,
  replyOutcome,
  statusOf,
} = await import('./data');
const { AddChargerPanel, ChargerCard, ChargerPanel, ConnectionSettings } = await import('./views');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  patch.mockReset();
  del.mockReset();
});

const NOW = Date.parse('2026-11-30T08:42:00Z');

const charger = (over: Partial<ChargePoint> = {}): ChargePoint => ({
  id: 'cp1',
  station_id: 's1',
  name: 'Charger 1',
  ocpp_identity: 'KGL-01',
  status: 'active',
  vendor: 'Winline',
  model: 'WL-240',
  serial_number: 'WL240-0091',
  firmware_version: '2.1.4',
  connected: true,
  connected_at: '2026-11-30T06:00:00Z',
  disconnected_at: null,
  last_seen_at: '2026-11-30T08:40:00Z',
  last_boot_at: '2026-11-30T05:59:00Z',
  configured_at: '2026-11-30T06:00:10Z',
  ocpp_status: 'Available',
  ocpp_error_code: 'NoError',
  created_at: '2026-11-29T10:00:00Z',
  connectors: [
    {
      connector_id: 2,
      pump_id: 'p6',
      pump_number: 6,
      product_type: 'EV_DC_FAST',
      connector_type: 'CCS',
      power_kw: 120,
      ocpp_status: 'Faulted',
      ocpp_error_code: 'GroundFailure',
      ocpp_status_at: '2026-11-30T08:10:00Z',
      live_status: 'offline',
    },
    {
      connector_id: 1,
      pump_id: 'p5',
      pump_number: 5,
      product_type: 'EV_DC_FAST',
      connector_type: 'CCS',
      power_kw: 120,
      ocpp_status: 'Charging',
      ocpp_error_code: 'NoError',
      ocpp_status_at: '2026-11-30T08:30:00Z',
      live_status: 'charging',
    },
  ],
  ...over,
});

const point = (over: Partial<Point> = {}): Point => ({
  id: 'p1',
  pump_number: 1,
  product_type: 'GASOLINE',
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

const evPoint = (over: Partial<Point> = {}) =>
  point({ kind: 'charger', product_type: 'EV_DC_FAST', unit: 'KWH', connector_type: 'CCS', power_kw: 60, price_per_unit: 380, ...over });

describe('status words', () => {
  it('says what the charger reports in plain words, with an icon and a tone', () => {
    expect(statusOf('Available')).toMatchObject({ label: 'Available', tone: 'success' });
    expect(statusOf('Preparing')).toMatchObject({ label: 'Preparing', tone: 'info' });
    expect(statusOf('Charging')).toMatchObject({ label: 'Charging', tone: 'info' });
    expect(statusOf('SuspendedEV')).toMatchObject({ label: 'Paused by the car', tone: 'warning' });
    expect(statusOf('SuspendedEVSE')).toMatchObject({ label: 'Paused by the charger', tone: 'warning' });
    expect(statusOf('Finishing').label).toBe('Finishing');
    expect(statusOf('Reserved').label).toBe('Reserved');
    expect(statusOf('Unavailable').label).toBe('Unavailable');
    expect(statusOf('Faulted', 'GroundFailure')).toMatchObject({ label: 'Fault · GroundFailure', tone: 'danger' });
    expect(statusOf('Faulted', 'NoError').label).toBe('Fault');
    expect(statusOf(null).label).toBe('No status yet');
    expect(statusOf('Charging').icon).toBeTruthy();
  });

  it('shows a connector as offline when its charger is not connected, and out of service in maintenance', () => {
    const c = charger().connectors[1];
    expect(connectorLook(c, true).label).toBe('Charging');
    expect(connectorLook(c, false).label).toBe('Offline');
    expect(connectorLook(c, true, true).label).toBe('Out of service');
  });

  it('describes a connector by number and power, naming the product only when it is retired', () => {
    expect(connectorLine(charger().connectors[1])).toBe('Connector 1 · 120 kW');
    expect(connectorLine({ connector_id: 2, product_type: 'EV_DC_ULTRA', power_kw: null })).toBe('Connector 2 · DC ultra');
  });
});

describe('times', () => {
  it('says how long ago, in minutes, hours and days', () => {
    expect(ago('2026-11-30T08:41:30Z', NOW)).toBe('just now');
    expect(ago('2026-11-30T08:40:00Z', NOW)).toBe('2 min ago');
    expect(ago('2026-11-30T07:40:00Z', NOW)).toBe('1 hour ago');
    expect(ago('2026-11-30T03:00:00Z', NOW)).toBe('5 hours ago');
    expect(ago('2026-11-28T08:00:00Z', NOW)).toBe('2 days ago');
    expect(ago('2026-11-30T08:43:00Z', NOW)).toBe('just now');
    expect(ago(null, NOW)).toBe('never');
  });

  it('gives the exact time in Kigali, and the day too for an older message', () => {
    expect(kigaliExact('2026-11-30T08:40:00Z')).toBe('30 Nov 2026, 10:40:00');
    expect(logTime('2026-11-30T08:41:05Z', NOW)).toBe('10:41:05');
    expect(logTime('2026-11-29T21:59:00Z', NOW)).toBe('29 Nov, 23:59:00');
    expect(logTime('2026-11-29T22:01:00Z', NOW)).toBe('00:01:00');
  });
});

describe('charge point ID', () => {
  it('accepts 3 to 48 letters, numbers, dots, dashes and underscores', () => {
    expect(checkIdentity('KGL-01')).toBeNull();
    expect(checkIdentity('winline_240.a')).toBeNull();
    expect(checkIdentity(' KGL-01 ')).toBeNull();
    expect(checkIdentity('a'.repeat(48))).toBeNull();
  });

  it('says what to change otherwise', () => {
    expect(checkIdentity('')).toBe('Enter the charge point ID set in the charger.');
    const rule = 'Use 3 to 48 letters, numbers, dots, dashes or underscores, with no spaces.';
    expect(checkIdentity('ab')).toBe(rule);
    expect(checkIdentity('KGL 01')).toBe(rule);
    expect(checkIdentity('KGL/01')).toBe(rule);
    expect(checkIdentity('a'.repeat(49))).toBe(rule);
  });
});

describe('grouping connectors under chargers', () => {
  it('puts a connector of an active charger in its card, and leaves the rest as cards of their own', () => {
    const rows = [
      point(),
      evPoint({ id: 'p5', pump_number: 5, charge_point_id: 'cp1', ocpp_connector_id: 1 }),
      evPoint({ id: 'p6', pump_number: 6, charge_point_id: 'cp1', ocpp_connector_id: 2 }),
      evPoint({ id: 'p7', pump_number: 7, charge_point_id: 'old', ocpp_connector_id: 1 }),
      evPoint({ id: 'p8', pump_number: 8, charge_point_id: 'unknown' }),
      evPoint({ id: 'p9', pump_number: 9 }),
    ];
    const g = groupConnectors(rows, [charger(), charger({ id: 'old', name: 'Charger 0', status: 'retired' })]);
    expect(g.points.map((p) => p.id)).toEqual(['p1', 'p7', 'p8', 'p9']);
    expect([...g.chargers[0].rows.keys()]).toEqual(['p5', 'p6']);
    expect(g.chargers[1].rows.size).toBe(0);
  });
});

describe('charger data', () => {
  it('polls one station’s chargers and a charger’s messages past the GET cache', async () => {
    get.mockResolvedValue({ data: [] });
    await getChargePoints('s1');
    expect(get).toHaveBeenCalledWith('/charge-points', { params: { station_id: 's1' }, headers: { 'x-no-cache': '1' } });
    await getMessages('cp1');
    expect(get).toHaveBeenCalledWith('/charge-points/cp1/messages', { params: { limit: 100 }, headers: { 'x-no-cache': '1' } });
  });

  it('puts replies and failures into words', () => {
    expect(replyOutcome('reset-soft', undefined, { status: 'Accepted' })).toEqual({ ok: true, title: 'Restart (soft): accepted' });
    expect(replyOutcome('unlock', 2, { status: 'UnlockFailed' })).toEqual({ ok: false, title: 'Unlock connector 2: could not unlock' });
    expect(replyOutcome('trigger-meter-values', 1, { status: 'Rejected' }).title).toBe('Read meter on connector 1: refused');
    expect(configurationOf({ configurationKey: [{ key: 'HeartbeatInterval', value: '300', readonly: false }], unknownKey: ['Foo'] })).toEqual({
      keys: [{ key: 'HeartbeatInterval', value: '300', readonly: false }],
      unknown: ['Foo'],
    });
    expect(configurationOf(null)).toEqual({ keys: [], unknown: [] });
    expect(commandFailure('Charger offline').title).toBe('Charger offline');
    expect(commandFailure('The charger did not answer').title).toBe('The charger did not answer');
    expect(commandFailure('Forbidden')).toEqual({ title: 'Forbidden', detail: null });
  });
});

describe('the add charger form', () => {
  const station = [point(), point({ id: 'p2', pump_number: 2 }), evPoint({ id: 'p3', pump_number: 3 }), evPoint({ id: 'p4', pump_number: 4, charge_point_id: 'cp9' })];
  const created = () =>
    post.mockResolvedValue({
      data: {
        charge_point: charger({ connected: false }),
        connection: { url: 'wss://api.relai.rw/ocpp', charge_point_id: 'KGL-01', password: 'pX7-91kq-Lm2' },
      },
    });

  it('starts with two new connectors, CCS2 at 120 kW, as the Winline 240 kW has', () => {
    expect(firstConnectors()).toEqual([
      { key: 0, mode: 'new', pumpId: null, connector: 'CCS', power: 120 },
      { key: 1, mode: 'new', pumpId: null, connector: 'CCS', power: 120 },
    ]);
  });

  it('builds the body, connector 1 first, with no number or product for a new connector, and asks for what is missing', () => {
    const draft: ChargerDraft = {
      name: ' Charger 1 ',
      identity: 'KGL-01',
      connectors: [
        { key: 0, mode: 'existing', pumpId: 'p3', connector: 'CCS', power: 120 },
        { key: 1, mode: 'new', pumpId: null, connector: 'CHADEMO', power: 60 },
      ],
    };
    expect(checkCharger('s1', draft).body).toEqual({
      station_id: 's1',
      name: 'Charger 1',
      ocpp_identity: 'KGL-01',
      connectors: [{ pump_id: 'p3' }, { connector_type: 'CHADEMO', power_kw: 60 }],
    });
    const bad = checkCharger('s1', {
      name: '',
      identity: 'KGL 01',
      connectors: [
        { ...draft.connectors[0], pumpId: null },
        { ...draft.connectors[1], power: null },
      ],
    });
    expect(bad.body).toBeNull();
    expect(bad.problems).toMatchObject({
      name: 'Give the charger a name, such as Charger 1.',
      identity: 'Use 3 to 48 letters, numbers, dots, dashes or underscores, with no spaces.',
      connectors: [{ pump: 'Choose which charger this connector is.' }, { power: 'Give the connector’s rated power in kW.' }],
    });
  });

  it('asks only the name and charge point ID for a Winline, and sends two new CCS2 connectors at 120 kW', async () => {
    created();
    const onCreated = vi.fn();
    render(<AddChargerPanel stationId="s1" points={[point()]} defaultName="Charger 1" onClose={vi.fn()} onCreated={onCreated} />);

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Charger 1');
    expect(screen.getByText(/A Winline 240 kW has 2 CCS2 connectors at 120 kW each/)).toBeTruthy();
    const groups = screen.getAllByRole('group', { name: /^Connector \d$/ });
    expect(groups).toHaveLength(2);
    for (const g of groups) {
      expect(within(g).getByTitle('CCS2')).toBeTruthy();
      expect(within(g).getByRole('spinbutton', { name: 'Power (kW)' })).toHaveProperty('value', '120');
      expect(within(g).queryByRole('spinbutton', { name: 'Number' })).toBeNull();
    }
    // No product to choose, and no charger set up by hand to link.
    expect(screen.queryByText('Sells')).toBeNull();
    expect(screen.queryByText(/DC fast|DC ultra/)).toBeNull();
    expect(screen.queryByText('What it is')).toBeNull();
    expect(screen.queryByText('Existing charger')).toBeNull();

    await userEvent.type(screen.getByRole('textbox', { name: 'Charge point ID' }), 'KGL 01');
    await userEvent.click(screen.getByRole('button', { name: 'Add charger' }));
    expect(screen.getByText('Use 3 to 48 letters, numbers, dots, dashes or underscores, with no spaces.')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByRole('textbox', { name: 'Charge point ID' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Charge point ID' }), 'KGL-01');
    await userEvent.click(screen.getByRole('button', { name: 'Add charger' }));
    expect(post).toHaveBeenCalledWith('/charge-points', {
      station_id: 's1',
      name: 'Charger 1',
      ocpp_identity: 'KGL-01',
      connectors: [
        { connector_type: 'CCS', power_kw: 120 },
        { connector_type: 'CCS', power_kw: 120 },
      ],
    });
    expect(await screen.findByText('Charger 1 added')).toBeTruthy();
    expect(screen.getByText('pX7-91kq-Lm2')).toBeTruthy();
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'cp1' }));
  });

  it('offers a charger set up by hand only when the station has one not on a charger yet', async () => {
    created();
    render(<AddChargerPanel stationId="s1" points={station} defaultName="Charger 1" onClose={vi.fn()} onCreated={vi.fn()} />);

    await userEvent.type(screen.getByRole('textbox', { name: 'Charge point ID' }), 'KGL-01');
    const first = screen.getByRole('group', { name: 'Connector 1' });
    const second = screen.getByRole('group', { name: 'Connector 2' });
    expect(within(first).getByText('New connector')).toBeTruthy();
    await userEvent.click(within(first).getByText('Existing charger'));
    await userEvent.clear(within(second).getByRole('spinbutton', { name: 'Power (kW)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add charger' }));
    expect(screen.getByText('Choose which charger this connector is.')).toBeTruthy();
    expect(screen.getByText('Give the connector’s rated power in kW.')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();

    await userEvent.click(within(first).getByRole('combobox', { name: 'Charger at this station' }));
    // Charger 4 is on a charger already, so only Charger 3 is offered.
    expect([...document.querySelectorAll('.ant-select-item-option')].map((o) => o.textContent)).toEqual(['Charger 3 · CCS2 · 60 kW']);
    await userEvent.click(await screen.findByTitle('Charger 3 · CCS2 · 60 kW'));
    await userEvent.type(within(second).getByRole('spinbutton', { name: 'Power (kW)' }), '150');
    await userEvent.click(screen.getByRole('button', { name: 'Add charger' }));

    expect(post).toHaveBeenCalledWith('/charge-points', {
      station_id: 's1',
      name: 'Charger 1',
      ocpp_identity: 'KGL-01',
      connectors: [{ pump_id: 'p3' }, { connector_type: 'CCS', power_kw: 150 }],
    });
  });

  it('adds and removes connectors, from 1 to 8, each new one CCS2 at 120 kW', async () => {
    render(<AddChargerPanel stationId="s1" points={[point()]} defaultName="Charger 1" onClose={vi.fn()} onCreated={vi.fn()} />);
    const add = screen.getByRole('button', { name: 'Add another connector' });
    for (let i = 0; i < 6; i += 1) await userEvent.click(add);
    expect(screen.getAllByRole('group', { name: /^Connector \d$/ })).toHaveLength(8);
    expect(screen.getByText('8 of 8')).toBeTruthy();
    expect(add).toHaveProperty('disabled', true);
    expect(within(screen.getByRole('group', { name: 'Connector 8' })).getByRole('spinbutton', { name: 'Power (kW)' })).toHaveProperty('value', '120');

    for (let i = 8; i > 1; i -= 1) await userEvent.click(screen.getByRole('button', { name: `Remove connector ${i}` }));
    expect(screen.getAllByRole('group', { name: /^Connector \d$/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Remove connector 1' })).toBeNull();
  });

  it('shows what the API refused', async () => {
    post.mockRejectedValue(new Error('A charger with that charge point ID already exists'));
    render(<AddChargerPanel stationId="s1" points={[point()]} defaultName="Charger 1" onClose={vi.fn()} onCreated={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Charge point ID' }), 'KGL-01');
    await userEvent.click(screen.getByRole('button', { name: 'Add charger' }));
    expect((await screen.findByRole('alert')).textContent).toContain('A charger with that charge point ID already exists');
  });
});

describe('connection settings', () => {
  it('warns that the password is shown once, and copies each value with a visible confirmation', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    render(<ConnectionSettings connection={{ url: 'wss://api.relai.rw/ocpp', charge_point_id: 'KGL-01', password: 'pX7-91kq-Lm2' }} />);

    expect(screen.getByText('This password is shown once. Copy it into the charger’s settings now.')).toBeTruthy();
    expect(screen.getByText(/Basic Auth/)).toBeTruthy();
    expect(screen.getByText(/subprotocol ocpp1\.6/)).toBeTruthy();
    expect(screen.getByText('wss://api.relai.rw/ocpp/KGL-01')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Copy password' }));
    expect(write).toHaveBeenCalledWith('pX7-91kq-Lm2');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(screen.getByText('Password copied.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Copy URL' }));
    expect(write).toHaveBeenLastCalledWith('wss://api.relai.rw/ocpp');
    await user.click(screen.getByRole('button', { name: 'Copy charge point ID' }));
    expect(write).toHaveBeenLastCalledWith('KGL-01');
  });
});

describe('the charger card', () => {
  const card = (cp: ChargePoint, rows = new Map<string, Point>()) =>
    render(
      <ChargerCard
        group={{ charger: cp, rows }}
        now={NOW}
        canManage
        onOpen={vi.fn()}
        onReport={vi.fn()}
        onStart={vi.fn()}
        onEnd={vi.fn()}
        onLog={vi.fn()}
      />,
    );

  it('shows whether it is online, when it was last seen, its firmware and each connector’s status', () => {
    card(charger(), new Map([['p5', evPoint({ id: 'p5', pump_number: 5, today: { quantity: 34.25, revenue: 13015, sales: 3 } })]]));
    const el = screen.getByRole('article', { name: 'Charger 1' });
    expect(within(el).getByText('Online')).toBeTruthy();
    expect(within(el).getByText('2 min ago').getAttribute('title')).toBe('30 Nov 2026, 10:40:00, Kigali time');
    expect(within(el).getByText('2.1.4')).toBeTruthy();
    const items = within(within(el).getByRole('list', { name: 'Connectors of Charger 1' })).getAllByRole('listitem');
    expect(items[0].textContent).toContain('Connector 1 · 120 kW');
    expect(items[0].textContent).toContain('Charging');
    expect(items[0].textContent).toContain('Number 5 · 34.3 kWh today');
    expect(items[1].textContent).toContain('Fault · GroundFailure');
  });

  it('says offline in words, and does not trust the last connector status', () => {
    card(charger({ connected: false }));
    const el = screen.getByRole('article', { name: 'Charger 1' });
    // The charger's own word, and each connector's chip.
    expect(within(el).getAllByText('Offline')).toHaveLength(3);
    expect(within(el).queryByText('Charging')).toBeNull();
    expect(within(el).queryByText(/Fault/)).toBeNull();
  });
});

describe('the charger panel', () => {
  const messages: OcppMessage[] = [
    { id: 'm3', direction: 'out', message_type: 3, action: 'Heartbeat', unique_id: 'u2', payload: { currentTime: '2026-11-30T08:41:00Z' }, at: '2026-11-30T08:41:00Z' },
    { id: 'm2', direction: 'in', message_type: 2, action: 'Heartbeat', unique_id: 'u2', payload: {}, at: '2026-11-30T08:40:59Z' },
    { id: 'm1', direction: 'in', message_type: 4, action: null, unique_id: 'u1', payload: ['NotImplemented', 'Unknown action', {}], at: '2026-11-29T20:00:00Z' },
  ];
  const panel = (over: Partial<ChargePoint> = {}, props: { onRetired?: () => void; onChanged?: () => void } = {}) =>
    render(
      <ChargerPanel
        charger={charger(over)}
        rows={new Map()}
        now={NOW}
        canManage
        onClose={vi.fn()}
        onChanged={props.onChanged ?? vi.fn()}
        onRetired={props.onRetired ?? vi.fn()}
      />,
    );

  it('shows its details and the message log, newest first', async () => {
    get.mockResolvedValue({ data: messages });
    panel();
    expect(screen.getByText('Winline')).toBeTruthy();
    expect(screen.getByText('WL240-0091')).toBeTruthy();
    expect(screen.getByText('Yes, 30 Nov 2026, 08:00:10')).toBeTruthy();
    expect(screen.getByText('Connected since')).toBeTruthy();

    const log = await screen.findByRole('list', { name: 'Messages, newest first' });
    const rows = within(log).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('10:41:00');
    expect(rows[0].textContent).toContain('Out');
    expect(rows[0].textContent).toContain('Heartbeat');
    expect(rows[0].textContent).toContain('Result');
    expect(rows[1].textContent).toContain('In');
    expect(rows[1].textContent).toContain('Call');
    expect(rows[2].textContent).toContain('29 Nov, 22:00:00');
    expect(rows[2].textContent).toContain('Error');
    expect(within(rows[2]).getByText('Show data')).toBeTruthy();
    expect(rows[2].querySelector('pre')?.textContent).toContain('"NotImplemented"');
    expect(get).toHaveBeenCalledWith('/charge-points/cp1/messages', { params: { limit: 100 }, headers: { 'x-no-cache': '1' } });
  });

  it('sends each command to its endpoint and shows the reply', async () => {
    get.mockResolvedValue({ data: [] });
    post.mockResolvedValue({ data: { command: 'x', reply: { status: 'Accepted' } } });
    panel();

    await userEvent.click(screen.getByRole('button', { name: 'Restart (soft)' }));
    expect(post).toHaveBeenLastCalledWith('/charge-points/cp1/commands/reset-soft');
    expect(await screen.findByText('Restart (soft): accepted')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Unlock connector 2' }));
    expect(post).toHaveBeenLastCalledWith('/charge-points/cp1/commands/unlock/2');

    await userEvent.click(screen.getByRole('button', { name: 'Read meter on connector 1' }));
    expect(post).toHaveBeenLastCalledWith('/charge-points/cp1/commands/trigger-meter-values/1');
    expect(await screen.findByText('Read meter on connector 1: accepted')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Restart (hard)' }));
    expect(post).toHaveBeenCalledTimes(3);
    await userEvent.click(within(screen.getByRole('group', { name: 'Restart Charger 1 now?' })).getByRole('button', { name: 'Restart now' }));
    expect(post).toHaveBeenLastCalledWith('/charge-points/cp1/commands/reset-hard');

    post.mockResolvedValue({
      data: {
        command: 'get-configuration',
        reply: { configurationKey: [{ key: 'HeartbeatInterval', value: '300', readonly: false }, { key: 'NumberOfConnectors', value: '2', readonly: true }], unknownKey: [] },
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Get configuration' }));
    expect(post).toHaveBeenLastCalledWith('/charge-points/cp1/commands/get-configuration');
    expect(await screen.findByText('Get configuration: 2 settings')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Configuration the charger reported' });
    const cells = within(table).getAllByRole('row').map((r) => r.textContent);
    expect(cells).toEqual(['SettingValueCan change', 'HeartbeatInterval300Yes', 'NumberOfConnectors2No']);
  });

  it('says plainly when the charger is offline', async () => {
    get.mockResolvedValue({ data: [] });
    post.mockRejectedValue(new Error('Charger offline'));
    panel({ connected: false, disconnected_at: '2026-11-30T08:00:00Z' });
    expect(screen.getByText('It is offline, so commands cannot reach it until it connects again.')).toBeTruthy();
    expect(screen.getByText('Disconnected since')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Unlock connector 1' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Charger offline');
    expect(alert.textContent).toContain('Commands reach it only while it is connected.');
  });

  it('makes a new password after asking, and shows the connection settings again', async () => {
    get.mockResolvedValue({ data: [] });
    post.mockResolvedValue({ data: { connection: { url: 'wss://api.relai.rw/ocpp', charge_point_id: 'KGL-01', password: 'new-Pass-77' } } });
    panel();
    await userEvent.click(screen.getByRole('button', { name: 'New password' }));
    expect(screen.getByText(/The old password stops working at once/)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Make new password' }));
    expect(post).toHaveBeenCalledWith('/charge-points/cp1/rotate-password');
    expect(await screen.findByText('new-Pass-77')).toBeTruthy();
    expect(screen.getByText('This password is shown once. Copy it into the charger’s settings now.')).toBeTruthy();
  });

  it('opens a charger to connecting without a password for testing, with a warning', async () => {
    get.mockResolvedValue({ data: [] });
    patch.mockResolvedValue({ data: charger({ allow_no_password: true }) });
    const onChanged = vi.fn();
    panel({}, { onChanged });
    expect(screen.queryByText('Anyone who knows this charge point ID can connect as this charger')).toBeNull();
    await userEvent.click(screen.getByRole('switch', { name: 'Allow connecting without a password (testing only)' }));
    expect(patch).toHaveBeenCalledWith('/charge-points/cp1', { allow_no_password: true });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('warns while a charger may connect without a password', () => {
    get.mockResolvedValue({ data: [] });
    panel({ allow_no_password: true });
    expect(screen.getByText('Anyone who knows this charge point ID can connect as this charger')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Allow connecting without a password (testing only)' })).toHaveProperty('ariaChecked', 'true');
  });

  it('renames, and retires after asking', async () => {
    get.mockResolvedValue({ data: [] });
    patch.mockResolvedValue({ data: charger({ name: 'Charger A' }) });
    del.mockResolvedValue({ data: charger({ status: 'retired' }) });
    const onChanged = vi.fn();
    const onRetired = vi.fn();
    panel({}, { onChanged, onRetired });

    const name = screen.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(name);
    await userEvent.type(name, 'Charger A');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(patch).toHaveBeenCalledWith('/charge-points/cp1', { name: 'Charger A' });
    expect(await screen.findByText('Name saved.')).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Retire charger' }));
    expect(del).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole('group', { name: 'Retire Charger 1?' })).getByRole('button', { name: 'Retire charger' }));
    expect(del).toHaveBeenCalledWith('/charge-points/cp1');
    await waitFor(() => expect(onRetired).toHaveBeenCalledWith(expect.objectContaining({ status: 'retired' })));
  });

  it('offers no commands or settings to the platform admin', async () => {
    get.mockResolvedValue({ data: messages });
    render(<ChargerPanel charger={charger()} rows={new Map()} now={NOW} canManage={false} onClose={vi.fn()} onChanged={vi.fn()} onRetired={vi.fn()} />);
    expect(await screen.findByRole('list', { name: 'Messages, newest first' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restart (soft)' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retire charger' })).toBeNull();
  });
});
