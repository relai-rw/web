import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Point } from '@/components/pumps/data';
import type { ChargeConnector, ChargePoint, ChargingSession } from './data';

const get = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: vi.fn(), delete: vi.fn() },
}));

const { chargingActionOf, chargingLabel, chargingOutcome } = await import('./data');
const { ChargerPanel } = await import('./views');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  get.mockResolvedValue({ data: [] });
});

const NOW = Date.parse('2026-11-30T08:42:00Z');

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

const connector = (over: Partial<ChargeConnector> = {}): ChargeConnector => ({
  connector_id: 1,
  pump_id: 'p5',
  pump_number: 5,
  product_type: 'EV_DC_FAST',
  connector_type: 'CCS',
  power_kw: 120,
  ocpp_status: 'Available',
  ocpp_error_code: 'NoError',
  ocpp_status_at: '2026-11-30T08:30:00Z',
  live_status: 'available',
  session: null,
  ...over,
});

const charger = (connectors: ChargeConnector[], over: Partial<ChargePoint> = {}): ChargePoint => ({
  id: 'cp1',
  station_id: 's1',
  name: 'Charger 1',
  ocpp_identity: 'KGL-01',
  status: 'active',
  vendor: 'Winline',
  model: 'WL-240',
  serial_number: null,
  firmware_version: '2.1.4',
  connected: true,
  connected_at: '2026-11-30T06:00:00Z',
  disconnected_at: null,
  last_seen_at: '2026-11-30T08:40:00Z',
  last_boot_at: null,
  configured_at: null,
  ocpp_status: 'Available',
  ocpp_error_code: 'NoError',
  created_at: '2026-11-29T10:00:00Z',
  connectors,
  ...over,
});

const panel = (cp: ChargePoint, { canManage = true, rows = new Map<string, Point>(), onChanged = vi.fn() } = {}) =>
  render(<ChargerPanel charger={cp} rows={rows} now={NOW} canManage={canManage} onClose={vi.fn()} onChanged={onChanged} onRetired={vi.fn()} />);

describe('which of start and stop a connector offers', () => {
  it('offers Stop while a charge is on it, and Start when it is available or preparing and nothing charges', () => {
    expect(chargingActionOf(connector({ session: session() }), true)).toBe('stop');
    expect(chargingActionOf(connector({ ocpp_status: 'Charging', session: session() }), true)).toBe('stop');
    expect(chargingActionOf(connector({ ocpp_status: 'Available' }), true)).toBe('start');
    expect(chargingActionOf(connector({ ocpp_status: 'Preparing' }), true)).toBe('start');
    // A finished charge waiting for payment does not stop the next one.
    expect(chargingActionOf(connector({ session: session({ status: 'awaiting_payment' }) }), true)).toBe('start');
  });

  it('offers neither on a fault, while finishing, offline, out for maintenance, or when the charger says Charging with no charge recorded', () => {
    expect(chargingActionOf(connector({ ocpp_status: 'Faulted' }), true)).toBeNull();
    expect(chargingActionOf(connector({ ocpp_status: 'Finishing' }), true)).toBeNull();
    expect(chargingActionOf(connector({ ocpp_status: 'Unavailable' }), true)).toBeNull();
    expect(chargingActionOf(connector({ ocpp_status: null }), true)).toBeNull();
    expect(chargingActionOf(connector(), false)).toBeNull();
    expect(chargingActionOf(connector(), true, true)).toBeNull();
    expect(chargingActionOf(connector({ ocpp_status: 'Charging' }), true)).toBeNull();
  });

  it('names the button and puts the reply into words', () => {
    expect(chargingLabel('start', 1)).toBe('Start charging on connector 1');
    expect(chargingLabel('stop', 2)).toBe('Stop charging on connector 2');
    expect(chargingOutcome('start', 1, { status: 'Accepted' })).toEqual({ ok: true, title: 'Start charging on connector 1: accepted' });
    expect(chargingOutcome('stop', 2, { status: 'Rejected' })).toEqual({ ok: false, title: 'Stop charging on connector 2: refused' });
  });
});

describe('starting and stopping a charge from the charger panel', () => {
  it('starts a charge on an available connector, shows the reply and refreshes', async () => {
    post.mockResolvedValue({ data: { command: 'remote-start', reply: { status: 'Accepted' } } });
    const onChanged = vi.fn();
    panel(charger([connector(), connector({ connector_id: 2, pump_id: 'p6', pump_number: 6, ocpp_status: 'Faulted', ocpp_error_code: 'GroundFailure' })]), { onChanged });

    expect(screen.queryByRole('button', { name: 'Start charging on connector 2' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Stop charging/ })).toBeNull();
    // The existing commands stay.
    expect(screen.getByRole('button', { name: 'Unlock connector 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Read meter on connector 2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Restart (soft)' })).toBeTruthy();
    expect(screen.getByText('Start charging needs the cable in the car first.')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Start charging on connector 1' }));
    expect(post).toHaveBeenCalledWith('/pumps/p5/charging/start');
    expect(await screen.findByText('Start charging on connector 1: accepted')).toBeTruthy();
    expect(screen.getByText('The charge shows on the connector once the charger starts it.')).toBeTruthy();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('stops the charge on a connector while it charges', async () => {
    post.mockResolvedValue({ data: { command: 'remote-stop', reply: { status: 'Accepted' } } });
    const onChanged = vi.fn();
    panel(charger([connector({ ocpp_status: 'Charging', live_status: 'charging', session: session() })]), { onChanged });
    expect(screen.queryByRole('button', { name: 'Start charging on connector 1' })).toBeNull();
    expect(screen.queryByText('Start charging needs the cable in the car first.')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Stop charging on connector 1' }));
    expect(post).toHaveBeenCalledWith('/pumps/p5/charging/stop');
    expect(await screen.findByText('Stop charging on connector 1: accepted')).toBeTruthy();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('shows what the API said when it did not work, and still refreshes', async () => {
    post.mockRejectedValue(new Error('The charger did not start the charge. Check the cable is in the car, then try again.'));
    const onChanged = vi.fn();
    panel(charger([connector({ ocpp_status: 'Preparing' })]), { onChanged });
    await userEvent.click(screen.getByRole('button', { name: 'Start charging on connector 1' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('The charger did not start the charge. Check the cable is in the car, then try again.');
    await waitFor(() => expect(onChanged).toHaveBeenCalled());

    post.mockRejectedValue(new Error('This connector is already charging'));
    await userEvent.click(screen.getByRole('button', { name: 'Start charging on connector 1' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('This connector is already charging'));
  });

  it('says plainly when the charger went offline', async () => {
    post.mockRejectedValue(new Error('Charger offline'));
    panel(charger([connector({ session: session() })], { connected: false }));
    // No Start while offline; a charge still recorded can be asked to stop.
    expect(screen.queryByRole('button', { name: 'Start charging on connector 1' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Stop charging on connector 1' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Charger offline');
    expect(alert.textContent).toContain('Commands reach it only while it is connected.');
  });

  it('offers no Start on a connector out for maintenance', () => {
    const row = { id: 'p5', maintenance: { id: 'm1' } } as unknown as Point;
    panel(charger([connector()]), { rows: new Map([['p5', row]]) });
    expect(screen.queryByRole('button', { name: 'Start charging on connector 1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Unlock connector 1' })).toBeTruthy();
  });

  it('offers neither to someone who cannot manage the station', () => {
    panel(charger([connector(), connector({ connector_id: 2, pump_id: 'p6', session: session({ pump_id: 'p6', connector_id: 2 }) })]), {
      canManage: false,
    });
    expect(screen.queryByRole('button', { name: /Start charging/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Stop charging/ })).toBeNull();
  });
});
