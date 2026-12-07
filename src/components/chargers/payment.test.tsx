import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import type { ChargePoint, ChargingSession } from './data';

const get = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: vi.fn(), delete: vi.fn() },
}));

const {
  canMarkUnpaid,
  canVoid,
  checkReason,
  dayRange,
  ebmLook,
  getDaySessions,
  markUnpaid,
  paymentFacts,
  saleHref,
  sessionNote,
  takenByText,
  unpaidByAttendant,
  voidSession,
  waitedWords,
} = await import('./data');
const { ChargerCard, ChargerPanel } = await import('./views');
const { SessionPanel } = await import('./sessions');

const NOW = Date.parse('2026-11-30T08:42:00Z');
const aline = { id: 'u1', name: 'Aline Uwase' };
const eric = { id: 'u2', name: 'Eric Mugisha' };
const manager = { id: 'm1', name: 'Grace Ineza' };

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

const session = (over: Partial<ChargingSession> = {}): ChargingSession => ({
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

const taken = (over: Partial<ChargingSession> = {}) =>
  session({ claimed_by: aline, claimed_at: '2026-11-30T08:31:00Z', shift_id: 'sh1', ...over });

const paid = (over: Partial<ChargingSession> = {}) =>
  taken({
    status: 'paid',
    transaction_id: 't9',
    sale: { id: 't9', payment_method: 'MOMO', total_amount: 10530, timestamp: '2026-11-30T08:33:10.123456+00:00', ebm_status: 'signed' },
    resolved_at: '2026-11-30T08:33:10Z',
    resolved_by: aline,
    ...over,
  });

const unpaid = (over: Partial<ChargingSession> = {}) =>
  taken({
    status: 'unpaid',
    unpaid_reason: 'The driver left without paying',
    resolved_at: '2026-11-30T08:40:00Z',
    resolved_by: aline,
    ...over,
  });

const voided = (over: Partial<ChargingSession> = {}) =>
  session({
    status: 'void',
    kwh: 0,
    amount: 0,
    void_reason: 'Test charge',
    resolved_at: '2026-11-30T08:41:00Z',
    resolved_by: manager,
    ...over,
  });

const fact = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;

describe('payment words', () => {
  it('asks for a reason of 5 to 500 characters', () => {
    expect(checkReason('')).toBe('Give a reason of at least 5 characters.');
    expect(checkReason('  left  ')).toBe('Give a reason of at least 5 characters.');
    expect(checkReason('Left early')).toBeNull();
    expect(checkReason('x'.repeat(501))).toBe('Keep the reason to 500 characters.');
  });

  it('voids until paid, and marks not paid only while waiting for payment', () => {
    expect(['charging', 'awaiting_payment', 'paid', 'unpaid', 'void'].filter((status) => canVoid({ status }))).toEqual([
      'charging',
      'awaiting_payment',
      'unpaid',
    ]);
    expect(['charging', 'awaiting_payment', 'paid', 'unpaid', 'void'].filter((status) => canMarkUnpaid({ status }))).toEqual([
      'awaiting_payment',
    ]);
  });

  it('says who holds an open charge', () => {
    expect(takenByText(taken())).toBe('Taken by Aline Uwase');
    expect(takenByText(taken({ status: 'charging' }))).toBe('Taken by Aline Uwase');
    expect(takenByText(taken({ claimed_by: { id: 'u9', name: null } }))).toBe('Taken by an attendant');
    expect(takenByText(session())).toBeNull();
    expect(takenByText(paid())).toBeNull();
  });

  it('sums a session up in a line for a list', () => {
    expect(sessionNote(taken())).toBe('Taken by Aline Uwase');
    expect(sessionNote(session())).toBeNull();
    expect(sessionNote(paid())).toBe('MoMo · Aline Uwase');
    expect(sessionNote(paid({ sale: { ...paid().sale!, payment_method: 'ACCOUNT' } }))).toBe('Prepaid balance · Aline Uwase');
    expect(sessionNote(unpaid())).toBe('Aline Uwase: The driver left without paying');
    expect(sessionNote(unpaid({ resolved_by: manager }))).toBe('Grace Ineza: The driver left without paying');
    expect(sessionNote(voided())).toBe('Grace Ineza: Test charge');
    // Answers from before payment have none of it.
    expect(sessionNote({ status: 'paid', claimed_by: null, unpaid_reason: null })).toBeNull();
    expect(sessionNote({ status: 'unpaid', claimed_by: null, unpaid_reason: null })).toBeNull();
  });

  it('lists who took a charge and how it ended', () => {
    expect(paymentFacts(session())).toEqual([{ label: 'Taken by', value: 'Nobody yet' }]);
    expect(paymentFacts(taken())).toEqual([
      { label: 'Taken by', value: 'Aline Uwase' },
      { label: 'Taken at', value: '30 Nov 2026, 10:31:00' },
    ]);
    expect(paymentFacts(paid()).map((f) => `${f.label}=${f.value}`)).toEqual([
      'Taken by=Aline Uwase',
      'Taken at=30 Nov 2026, 10:31:00',
      'Paid with=MoMo',
      'Sale amount=RWF 10,530',
      'Paid at=30 Nov 2026, 10:33:10',
    ]);
    expect(paymentFacts(unpaid({ resolved_by: manager })).map((f) => `${f.label}=${f.value}`)).toEqual([
      'Taken by=Aline Uwase',
      'Taken at=30 Nov 2026, 10:31:00',
      'Marked not paid by=Grace Ineza',
      'Marked at=30 Nov 2026, 10:40:00',
      'Reason=The driver left without paying',
    ]);
    expect(paymentFacts(voided())).toEqual([
      { label: 'Voided by', value: 'Grace Ineza' },
      { label: 'Voided at', value: '30 Nov 2026, 10:41:00' },
      { label: 'Reason', value: 'Test charge', wide: true },
    ]);
    // A shift closed on its own gives its charges back to the station: nobody holds them.
    expect(paymentFacts(session({ claimed_by: null, claimed_at: null }))).toEqual([{ label: 'Taken by', value: 'Nobody yet' }]);
  });

  it('says the EBM receipt as the Tax and EBM page does', () => {
    expect(ebmLook('signed')).toEqual({ label: 'Signed by RRA', tone: 'success' });
    expect(ebmLook('pending')).toEqual({ label: 'Waiting for RRA', tone: 'warning' });
    expect(ebmLook('sending')).toEqual({ label: 'Waiting for RRA', tone: 'warning' });
    expect(ebmLook('failed')).toEqual({ label: 'RRA did not sign it', tone: 'danger' });
    expect(ebmLook('cancelled')).toEqual({ label: 'Cancelled', tone: 'neutral' });
    expect(ebmLook('odd')).toEqual({ label: 'odd', tone: 'neutral' });
  });

  it('links a sale to Transactions on its Kigali day', () => {
    const href = saleHref({ id: 't9', timestamp: '2026-11-29T22:30:00Z' });
    const q = new URL(href, 'https://x').searchParams;
    expect(href.startsWith('/transactions?')).toBe(true);
    expect(q.get('from')).toBe('2026-11-30');
    expect(q.get('to')).toBe('2026-11-30');
    expect(q.get('sale')).toBe('t9');
    expect(q.get('at')).toBe('2026-11-29T22:30:00Z');
  });

  it('says how long a charge has waited, in days past a day', () => {
    expect(waitedWords('2026-11-30T08:41:40Z', NOW)).toBe('less than a minute');
    expect(waitedWords('2026-11-30T08:00:00Z', NOW)).toBe('42 minutes');
    expect(waitedWords('2026-11-30T07:37:00Z', NOW)).toBe('1 hour 5 minutes');
    expect(waitedWords('2026-11-29T08:00:00Z', NOW)).toBe('1 day');
    expect(waitedWords('2026-11-27T06:30:00Z', NOW)).toBe('3 days 2 hours');
  });

  it('reads a day as the report day, midnight to midnight Kigali time, as the API filters started_at (>= from, < to)', () => {
    expect(dayRange('2026-11-30')).toEqual({ from: '2026-11-30T00:00:00+02:00', to: '2026-12-01T00:00:00+02:00' });
    expect(dayRange('2026-12-31')).toEqual({ from: '2026-12-31T00:00:00+02:00', to: '2027-01-01T00:00:00+02:00' });
    const { from, to } = dayRange('2026-11-30');
    const inDay = (iso: string) => Date.parse(iso) >= Date.parse(from) && Date.parse(iso) < Date.parse(to);
    // 23:30 in Kigali on 29 Nov belongs to the 29th; 00:30 and 23:30 on 30 Nov to the 30th; 00:30 on 1 Dec to the 1st.
    expect(inDay('2026-11-29T21:30:00Z')).toBe(false);
    expect(inDay('2026-11-29T22:30:00Z')).toBe(true);
    expect(inDay('2026-11-30T21:30:00Z')).toBe(true);
    expect(inDay('2026-11-30T22:30:00Z')).toBe(false);
  });

  it('sends the "+" of the Kigali offset encoded, so it survives the query string', () => {
    const uri = axios.getUri({ baseURL: 'https://api.relai.rw/api', url: '/charging-sessions', params: dayRange('2026-11-30') });
    expect(uri).toBe('https://api.relai.rw/api/charging-sessions?from=2026-11-30T00:00:00%2B02:00&to=2026-12-01T00:00:00%2B02:00');
    const q = new URL(uri).searchParams;
    expect([q.get('from'), q.get('to')]).toEqual(['2026-11-30T00:00:00+02:00', '2026-12-01T00:00:00+02:00']);
  });

  it('groups charges not paid by the attendant who held them, largest first', () => {
    const groups = unpaidByAttendant([
      unpaid({ id: 'a', amount: 3000, kwh: 6.67 }),
      unpaid({ id: 'b', claimed_by: eric, resolved_by: eric, amount: 9000, kwh: 20 }),
      unpaid({ id: 'c', amount: 4500, kwh: 10.01, resolved_by: manager }),
      // Nobody took it; a manager marked it.
      unpaid({ id: 'd', claimed_by: null, claimed_at: null, resolved_by: manager, amount: 900, kwh: 2 }),
      unpaid({ id: 'e', claimed_by: null, resolved_by: null, amount: 100, kwh: 0.22 }),
    ]);
    expect(groups.map((g) => [g.person?.name ?? null, g.sessions.map((s) => s.id).join(''), g.amount, g.kwh])).toEqual([
      ['Eric Mugisha', 'b', 9000, 20],
      ['Aline Uwase', 'ac', 7500, 16.68],
      ['Grace Ineza', 'd', 900, 2],
      [null, 'e', 100, 0.22],
    ]);
  });
});

describe('payment requests', () => {
  it('reads one day of charges with one status, past the GET cache', async () => {
    get.mockResolvedValue({ data: { data: [taken()] } });
    expect(await getDaySessions('s1', 'awaiting_payment', '2026-11-30')).toEqual([taken()]);
    expect(get).toHaveBeenCalledWith('/charging-sessions', {
      params: {
        station_id: 's1',
        status: 'awaiting_payment',
        from: '2026-11-30T00:00:00+02:00',
        to: '2026-12-01T00:00:00+02:00',
        limit: 200,
      },
      headers: { 'x-no-cache': '1' },
    });
    get.mockResolvedValue({ data: {} });
    expect(await getDaySessions('s1', 'unpaid', '2026-11-30')).toEqual([]);
  });

  it('voids and marks not paid with the reason, trimmed', async () => {
    post.mockResolvedValue({ data: voided() });
    expect(await voidSession('ses2', '  Test charge ')).toEqual(voided());
    expect(post).toHaveBeenCalledWith('/charging-sessions/ses2/void', { reason: 'Test charge' });
    post.mockResolvedValue({ data: unpaid() });
    expect(await markUnpaid('ses2', 'The driver left without paying')).toEqual(unpaid());
    expect(post).toHaveBeenLastCalledWith('/charging-sessions/ses2/unpaid', { reason: 'The driver left without paying' });
  });
});

describe('the session view: who holds it and how it ended', () => {
  const open = (s: ChargingSession, props: Partial<Parameters<typeof SessionPanel>[0]> = {}) => {
    get.mockResolvedValue({ data: { ...s, samples: [] } });
    return render(<SessionPanel session={s} onClose={vi.fn()} {...props} />);
  };

  it('says nobody has taken a finished charge yet, and who can', async () => {
    open(session());
    await screen.findByText('The charger sent no meter readings for this session.');
    expect(screen.getByRole('heading', { name: 'Payment' })).toBeTruthy();
    expect(fact('Taken by')).toBe('Nobody yet');
    expect(screen.getByText('Any attendant on shift at the station can take the payment in the app.')).toBeTruthy();
    expect(screen.queryByText(/^Taken by /)).toBeNull();
  });

  it('shows the attendant who holds it, beside the status', async () => {
    open(taken());
    await screen.findByText('The charger sent no meter readings for this session.');
    expect(screen.getByText('Taken by Aline Uwase')).toBeTruthy();
    expect(fact('Taken by')).toBe('Aline Uwase');
    expect(fact('Taken at')).toBe('30 Nov 2026, 10:31:00');
    expect(screen.queryByText('Any attendant on shift at the station can take the payment in the app.')).toBeNull();
  });

  it('shows the sale once paid, with its EBM receipt and a link to it in Transactions', async () => {
    open(paid());
    await screen.findByText('The charger sent no meter readings for this session.');
    expect(screen.getByText('Paid')).toBeTruthy();
    expect(fact('Paid with')).toBe('MoMo');
    expect(fact('Sale amount')).toBe('RWF 10,530');
    expect(fact('Paid at')).toBe('30 Nov 2026, 10:33:10');
    expect(fact('EBM receipt')).toBe('Signed by RRA');
    const link = screen.getByRole('link', { name: 'Open the sale in Transactions' });
    const q = new URL(link.getAttribute('href')!, 'https://x').searchParams;
    expect([q.get('from'), q.get('to'), q.get('sale')]).toEqual(['2026-11-30', '2026-11-30', 't9']);
    // Paid charges are undone through their sale, not here.
    expect(screen.queryByRole('heading', { name: 'Close without payment' })).toBeNull();
  });

  it('leaves the EBM receipt out when the station has no EBM device', async () => {
    open(paid({ sale: { ...paid().sale!, ebm_status: null } }));
    await screen.findByText('The charger sent no meter readings for this session.');
    expect(screen.queryByText('EBM receipt', { selector: 'dt' })).toBeNull();
    expect(fact('Paid with')).toBe('MoMo');
  });

  it('opens the sale on the same page when asked to', async () => {
    const onOpenSale = vi.fn();
    open(paid(), { onOpenSale });
    await userEvent.click(await screen.findByRole('button', { name: 'Open the sale' }));
    expect(onOpenSale).toHaveBeenCalledWith(paid().sale);
    expect(screen.queryByRole('link', { name: 'Open the sale in Transactions' })).toBeNull();
  });

  it('shows why a charge was not paid, who said so and when', async () => {
    open(unpaid({ resolved_by: manager }));
    await screen.findByText('The charger sent no meter readings for this session.');
    expect(screen.getByText('Not paid')).toBeTruthy();
    expect(fact('Marked not paid by')).toBe('Grace Ineza');
    expect(fact('Marked at')).toBe('30 Nov 2026, 10:40:00');
    expect(fact('Reason')).toBe('The driver left without paying');
  });

  it('shows why a charge was voided, who did it and when', async () => {
    open(voided());
    await screen.findByText('The charger sent no meter readings for this session.');
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(fact('Voided by')).toBe('Grace Ineza');
    expect(fact('Voided at')).toBe('30 Nov 2026, 10:41:00');
    expect(fact('Reason')).toBe('Test charge');
  });

  it('loads a session from its id alone, as from a sale', async () => {
    let answer: (v: unknown) => void = () => {};
    get.mockReturnValue(new Promise((r) => (answer = r)));
    render(<SessionPanel sessionId="ses2" onClose={vi.fn()} />);
    expect(await screen.findByText('Charging session')).toBeTruthy();
    await act(async () => answer({ data: { ...paid(), samples: [] } }));
    expect(await screen.findByText('Charger 1 · connector 2')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/charging-sessions/ses2', { headers: { 'x-no-cache': '1' } });
    expect(fact('Paid with')).toBe('MoMo');
  });

  it('says so when a session from its id cannot be loaded', async () => {
    get.mockRejectedValue(new Error('Charging session not found'));
    render(<SessionPanel sessionId="nope" onClose={vi.fn()} />);
    expect(await screen.findByText('The session could not be loaded.')).toBeTruthy();
  });
});

describe('the session view: closing a charge without payment', () => {
  const open = (s: ChargingSession, canManage = true, onChanged = vi.fn()) => {
    get.mockResolvedValue({ data: { ...s, samples: [] } });
    render(<SessionPanel session={s} canManage={canManage} onClose={vi.fn()} onChanged={onChanged} />);
    return onChanged;
  };
  const section = () => within(screen.getByRole('region', { name: 'Close without payment' }));

  it('offers Mark not paid and Void for a charge waiting for payment', async () => {
    open(taken());
    await screen.findByText('The charger sent no meter readings for this session.');
    expect(section().getByRole('button', { name: 'Mark not paid' })).toBeTruthy();
    expect(section().getByRole('button', { name: 'Void' })).toBeTruthy();
  });

  it('offers only Void while charging and once not paid, and nothing once paid or void', () => {
    // The list's row shows at once; the full session never arrives here.
    get.mockReturnValue(new Promise(() => {}));
    const { unmount } = render(<SessionPanel session={taken({ status: 'charging', stopped_at: null })} canManage onClose={vi.fn()} />);
    expect(section().queryByRole('button', { name: 'Mark not paid' })).toBeNull();
    expect(section().getByRole('button', { name: 'Void' })).toBeTruthy();
    unmount();
    const second = render(<SessionPanel session={unpaid()} canManage onClose={vi.fn()} />);
    expect(section().queryByRole('button', { name: 'Mark not paid' })).toBeNull();
    expect(section().getByRole('button', { name: 'Void' })).toBeTruthy();
    second.unmount();
    const third = render(<SessionPanel session={paid()} canManage onClose={vi.fn()} />);
    expect(screen.queryByRole('region', { name: 'Close without payment' })).toBeNull();
    third.unmount();
    render(<SessionPanel session={voided()} canManage onClose={vi.fn()} />);
    expect(screen.queryByRole('region', { name: 'Close without payment' })).toBeNull();
  });

  it('shows no actions to someone who is not a manager or company admin', async () => {
    open(taken(), false);
    await screen.findByText('The charger sent no meter readings for this session.');
    expect(screen.queryByRole('region', { name: 'Close without payment' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Void' })).toBeNull();
  });

  it('marks a charge not paid with a reason of at least 5 characters, then refreshes', async () => {
    const onChanged = open(taken());
    await screen.findByText('The charger sent no meter readings for this session.');
    await userEvent.click(section().getByRole('button', { name: 'Mark not paid' }));
    expect(section().getByText('Mark this charge not paid?')).toBeTruthy();
    const box = section().getByLabelText('Why was it not paid?');
    await userEvent.type(box, 'Left');
    await userEvent.click(section().getByRole('button', { name: 'Mark not paid' }));
    expect(section().getByText('Give a reason of at least 5 characters.')).toBeTruthy();
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(post).not.toHaveBeenCalled();

    const after = unpaid({ unpaid_reason: 'Left without paying', resolved_by: manager });
    post.mockResolvedValue({ data: after });
    get.mockResolvedValue({ data: { ...after, samples: [] } });
    await userEvent.type(box, ' without paying');
    await userEvent.click(section().getByRole('button', { name: 'Mark not paid' }));
    expect(post).toHaveBeenCalledWith('/charging-sessions/ses2/unpaid', { reason: 'Left without paying' });
    expect(await screen.findByText('Marked not paid.')).toBeTruthy();
    expect(onChanged).toHaveBeenCalledWith(after);
    expect(screen.getByText('Not paid')).toBeTruthy();
    expect(fact('Reason')).toBe('Left without paying');
    expect(fact('Marked not paid by')).toBe('Grace Ineza');
    // Refreshed from the API after the change.
    expect(get.mock.calls.filter(([url]) => url === '/charging-sessions/ses2').length).toBeGreaterThanOrEqual(2);
    // Once not paid, it can still be voided, but not marked again.
    expect(section().queryByRole('button', { name: 'Mark not paid' })).toBeNull();
    expect(section().getByRole('button', { name: 'Void' })).toBeTruthy();
  });

  it('voids a charge with its reason', async () => {
    const onChanged = open(session({ kwh: 0, amount: 0 }));
    await screen.findByText('The charger sent no meter readings for this session.');
    await userEvent.click(section().getByRole('button', { name: 'Void' }));
    expect(section().getByText('Void this charge?')).toBeTruthy();
    post.mockResolvedValue({ data: voided() });
    get.mockResolvedValue({ data: { ...voided(), samples: [] } });
    await userEvent.type(section().getByLabelText('Why void it?'), 'Test charge');
    await userEvent.click(section().getByRole('button', { name: 'Void charge' }));
    expect(post).toHaveBeenCalledWith('/charging-sessions/ses2/void', { reason: 'Test charge' });
    expect(await screen.findByText('The charge is voided.')).toBeTruthy();
    expect(onChanged).toHaveBeenCalledWith(voided());
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Close without payment' })).toBeNull();
  });

  it('shows the API’s refusal as it gives it, and keeps the reason', async () => {
    open(taken());
    await screen.findByText('The charger sent no meter readings for this session.');
    await userEvent.click(section().getByRole('button', { name: 'Void' }));
    post.mockRejectedValue(new Error('A paid charge is voided by undoing its sale'));
    await userEvent.type(section().getByLabelText('Why void it?'), 'Test charge');
    await userEvent.click(section().getByRole('button', { name: 'Void charge' }));
    expect((await screen.findByRole('alert')).textContent).toBe('A paid charge is voided by undoing its sale');
    expect((section().getByLabelText('Why void it?') as HTMLTextAreaElement).value).toBe('Test charge');
  });

  it('cancels back to the two buttons', async () => {
    open(taken());
    await screen.findByText('The charger sent no meter readings for this session.');
    await userEvent.click(section().getByRole('button', { name: 'Mark not paid' }));
    await userEvent.click(section().getByRole('button', { name: 'Cancel' }));
    expect(section().queryByLabelText('Why was it not paid?')).toBeNull();
    expect(section().getByRole('button', { name: 'Void' })).toBeTruthy();
  });
});

describe('who holds a charge, in lists', () => {
  const charger = (session: ChargingSession | null): ChargePoint => ({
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
    last_seen_at: null,
    last_boot_at: null,
    configured_at: null,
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
        ocpp_status: 'Available',
        ocpp_error_code: 'NoError',
        ocpp_status_at: null,
        live_status: 'available',
        session,
      },
    ],
  });

  it('says who took a finished charge on the charger card', () => {
    render(
      <ChargerCard
        group={{ charger: charger(taken()), rows: new Map() }}
        now={NOW}
        canManage
        onOpen={vi.fn()}
        onReport={vi.fn()}
        onStart={vi.fn()}
        onEnd={vi.fn()}
        onLog={vi.fn()}
      />,
    );
    expect(screen.getByText('Finished · collect RWF 10,530')).toBeTruthy();
    expect(screen.getByText('Taken by Aline Uwase')).toBeTruthy();
  });

  it('puts who holds or settled each session under its status, and lets a manager close one', async () => {
    const list = [taken(), paid({ id: 'ses3' }), unpaid({ id: 'ses4' }), voided({ id: 'ses5' })];
    get.mockImplementation(async (url: string) => {
      if (url === '/charging-sessions') return { data: { data: list } };
      if (url === '/charging-sessions/ses2') return { data: { ...taken(), samples: [] } };
      return { data: [] };
    });
    render(<ChargerPanel charger={charger(taken())} rows={new Map()} now={NOW} canManage onClose={vi.fn()} onChanged={vi.fn()} onRetired={vi.fn()} />);
    const table = await screen.findByRole('table', { name: 'Charging sessions on Charger 1, newest first' });
    const rows = within(table).getAllByRole('row').slice(1).map((r) => r.lastElementChild?.textContent);
    expect(rows).toEqual([
      'Waiting for paymentTaken by Aline Uwase',
      'PaidMoMo · Aline Uwase',
      'Not paidAline Uwase: The driver left without paying',
      'CancelledGrace Ineza: Test charge',
    ]);
    await userEvent.click(within(table).getAllByRole('button')[0]);
    expect(await screen.findByRole('region', { name: 'Close without payment' })).toBeTruthy();
  });
});
