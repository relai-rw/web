import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Point, PumpMeter } from './data';
import type { TankLevel } from '@/components/stock/data';

const post = vi.fn();
const get = vi.fn();
const put = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { post: (...a: unknown[]) => post(...a), get: (...a: unknown[]) => get(...a), put: (...a: unknown[]) => put(...a), patch: vi.fn() },
}));

const { AddPointModal, MaintenanceBanners, PointCard, PumpProductField, SetIndexModal, lastSale, pointMeta, pumpMeters, sinceLabel, tankCell } = await import('./views');

const point = (over: Partial<Point> = {}): Point => ({
  id: 'p1',
  pump_number: 1,
  product_type: 'GASOLINE',
  unit: 'L',
  kind: 'pump',
  connector_type: null,
  power_kw: null,
  status: 'in_use',
  in_open_shift: true,
  last_sale_at: '2026-11-21T09:32:00Z',
  today: { quantity: 512, revenue: 836096, sales: 90 },
  last_reading: 12962.9,
  price_per_unit: 1633,
  maintenance: null,
  ...over,
});

describe('pump cards', () => {
  it('describes a pump by product and price, a charger by connector and power too', () => {
    expect(pointMeta(point())).toBe('Gasoline · RWF 1,633 per litre');
    expect(pointMeta(point({ kind: 'charger', product_type: 'EV_DC_FAST', unit: 'KWH', connector_type: 'CCS', power_kw: 60, price_per_unit: 380 }))).toBe(
      'EV charging · CCS2 · 60 kW · RWF 380 per kWh',
    );
    expect(pointMeta(point({ price_per_unit: null }))).toBe('Gasoline · no price set');
  });

  it('says when, in Kigali time, relative to today', () => {
    const now = Date.parse('2026-11-21T09:00:00Z');
    expect(sinceLabel('2026-11-21T07:20:00Z', now)).toBe('09:20');
    expect(sinceLabel('2026-11-20T12:20:00Z', now)).toBe('yesterday at 14:20');
  });

  it('gives the last sale as a time, "Yesterday", or the day alone', () => {
    const now = Date.parse('2026-11-21T09:00:00Z');
    expect(lastSale('2026-11-21T07:20:00Z', now)).toBe('09:20');
    expect(lastSale('2026-11-20T12:20:00Z', now)).toBe('Yesterday');
    expect(lastSale('2026-11-19T13:00:00Z', now)).toBe('Thu 19 Nov');
    expect(lastSale(null, now)).toBe('Never');
  });

  it('shows the day so far and the meter', () => {
    render(<PointCard point={point()} now={Date.parse('2026-11-21T10:00:00Z')} canManage onReport={vi.fn()} onStart={vi.fn()} onEnd={vi.fn()} onLog={vi.fn()} />);
    const card = screen.getByRole('article', { name: 'Pump 1' });
    expect(card.textContent).toContain('In use');
    expect(card.textContent).toContain('512.0');
    expect(card.textContent).toContain('12,962.9');
    expect(card.textContent).toContain('11:32');
  });

  it("shows a fuel pump's tank, shared by its fuel's pumps, instead of its own reading", () => {
    const tanks: TankLevel[] = [
      { product: 'GASOLINE', unit: 'L', level: 1980, last_reading: null, sold_since_reading: 20, delivered_since_reading: 0, restock: null },
      { product: 'DIESEL', unit: 'L', level: null, last_reading: null, sold_since_reading: null, delivered_since_reading: null, restock: null },
    ];
    const props = { now: Date.parse('2026-11-21T10:00:00Z'), canManage: true, onReport: vi.fn(), onStart: vi.fn(), onEnd: vi.fn(), onLog: vi.fn(), tanks };
    const { unmount } = render(<PointCard point={point()} {...props} />);
    let card = screen.getByRole('article', { name: 'Pump 1' });
    expect(card.textContent).toContain('Tank');
    expect(card.textContent).toContain('1,980.0');
    expect(card.textContent).not.toContain('12,962.9');
    unmount();

    render(<PointCard point={point({ id: 'p2', pump_number: 2, product_types: ['GASOLINE', 'DIESEL'] })} {...props} />);
    card = screen.getByRole('article', { name: 'Pump 2' });
    expect(card.textContent).toContain('Tanks');
    expect(card.textContent).toContain('Gasoline 1,980.0');
    expect(card.textContent).toContain('Diesel Unknown');
  });

  it("keeps a charger's own meter reading", () => {
    const charger = point({ kind: 'charger', product_type: 'EV_DC_FAST', unit: 'KWH', connector_type: 'CCS', power_kw: 60, last_reading: 812.4 });
    expect(tankCell(charger, [])).toBeNull();
    expect(tankCell(point(), null)).toBeNull();
    expect(tankCell(point(), [])).toEqual(['Tank', 'Unknown']);
  });

  it('offers maintenance to managers only, and the way back when it is out', async () => {
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const { rerender } = render(<PointCard point={point()} now={0} canManage onReport={vi.fn()} onStart={onStart} onEnd={onEnd} onLog={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'More for Pump 1' }));
    await userEvent.click(await screen.findByText('Take out for maintenance'));
    expect(onStart).toHaveBeenCalled();

    const out = point({ status: 'offline', maintenance: { id: 'm', pumpId: 'p1', pumpNumber: 1, startedAt: '2026-11-21T07:00:00Z', startedBy: 'Jean Claude', reason: 'Nozzle leaking', endedAt: null, endedBy: null, resolution: null } });
    rerender(<PointCard point={out} now={0} canManage={false} onReport={vi.fn()} onStart={onStart} onEnd={onEnd} onLog={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'More for Pump 1' }));
    expect(screen.queryByText('Put back in service')).toBeNull();
  });

  it('raises a banner for each point out of service, saying who and why', () => {
    const out = point({ maintenance: { id: 'm', pumpId: 'p1', pumpNumber: 1, startedAt: '2026-11-21T07:00:00Z', startedBy: 'Jean Claude', reason: 'Nozzle leaking', endedAt: null, endedBy: null, resolution: null } });
    render(<MaintenanceBanners points={[out, point({ id: 'p2', pump_number: 2 })]} now={Date.parse('2026-11-21T10:00:00Z')} onLog={vi.fn()} />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByText('Pump 1 has been offline since 09:00')).toBeTruthy();
    expect(screen.getByText(/by Jean Claude: Nozzle leaking/)).toBeTruthy();
  });

  it('tags a dual pump with both fuels, and names both with their prices', () => {
    const dual = point({ product_types: ['GASOLINE', 'DIESEL'] });
    render(<PointCard point={dual} now={0} canManage onReport={vi.fn()} onStart={vi.fn()} onEnd={vi.fn()} onLog={vi.fn()} />);
    const card = screen.getByRole('article', { name: 'Pump 1' });
    expect(within(card).getByText('GAS')).toBeTruthy();
    expect(within(card).getByText('DSL')).toBeTruthy();
    expect(pointMeta(dual)).toBe('Gasoline and diesel');
    expect(pointMeta(dual, { GASOLINE: 1633, DIESEL: 1592 })).toBe('Gasoline RWF 1,633 · diesel RWF 1,592');
    expect(pointMeta(dual, { GASOLINE: 1633 })).toBe('Gasoline RWF 1,633 · diesel no price set');
  });

  it('falls back to product_type when the response has no product_types', () => {
    render(<PointCard point={point({ product_type: 'DIESEL' })} now={0} canManage onReport={vi.fn()} onStart={vi.fn()} onEnd={vi.fn()} onLog={vi.fn()} />);
    const card = screen.getByRole('article', { name: 'Pump 1' });
    expect(within(card).getByText('DSL')).toBeTruthy();
    expect(within(card).queryByText('GAS')).toBeNull();
  });

  it('keeps showing an old AC charger as AC', () => {
    const ac = point({ product_type: 'EV_AC', kind: 'charger', unit: 'KWH', connector_type: 'TYPE2', power_kw: 22, price_per_unit: 250 });
    render(<PointCard point={ac} now={0} canManage onReport={vi.fn()} onStart={vi.fn()} onEnd={vi.fn()} onLog={vi.fn()} />);
    expect(within(screen.getByRole('article', { name: 'Charger 1' })).getByText('EV AC')).toBeTruthy();
    expect(pointMeta(ac)).toBe('AC · Type 2 · 22 kW · RWF 250 per kWh');
  });
});

describe('pump index', () => {
  const dual = point({ id: 'p2', pump_number: 2, product_types: ['GASOLINE', 'DIESEL'] });
  const meters: PumpMeter[] = [
    { pump_id: 'p1', pump_number: 1, product: 'GASOLINE', reading: 100, read_at: null },
    { pump_id: 'p2', pump_number: 2, product: 'GASOLINE', reading: 45210.35, read_at: '2026-11-21T04:00:00Z' },
  ];
  const props = { now: 0, onReport: vi.fn(), onStart: vi.fn(), onEnd: vi.fn(), onLog: vi.fn() };

  it("shows a fuel pump's index for each fuel it sells, and none for a charger or before indexes", () => {
    const { unmount } = render(<PointCard point={dual} {...props} canManage meters={meters} />);
    const index = screen.getByRole('article', { name: 'Pump 2' }).querySelector('dl[aria-label="Pump 2 index"]')!;
    expect(index.textContent).toContain('Gasoline45,210.35');
    expect(index.textContent).toContain('DieselNot set');
    unmount();

    expect(pumpMeters(dual, null)).toBeNull();
    expect(pumpMeters(point({ kind: 'charger', product_type: 'EV_DC_FAST', unit: 'KWH' }), meters)).toBeNull();
    render(<PointCard point={dual} {...props} canManage />);
    expect(screen.getByRole('article', { name: 'Pump 2' }).textContent).not.toContain('Index');
  });

  it('offers Set index to managers only', async () => {
    const onSetIndex = vi.fn();
    const { rerender } = render(<PointCard point={dual} {...props} canManage meters={meters} onSetIndex={onSetIndex} />);
    await userEvent.click(screen.getByRole('button', { name: 'More for Pump 2' }));
    await userEvent.click(await screen.findByText('Set index'));
    expect(onSetIndex).toHaveBeenCalled();

    rerender(<PointCard point={point({ id: 'p9', pump_number: 9 })} {...props} canManage={false} meters={meters} onSetIndex={onSetIndex} />);
    await userEvent.click(screen.getByRole('button', { name: 'More for Pump 9' }));
    await screen.findAllByText('Maintenance log');
    expect(within(screen.getAllByRole('menu').at(-1)!).queryByText('Set index')).toBeNull();
  });

  it('sets the index of the fuels that were changed, with the reason', async () => {
    put.mockReset();
    const saved: PumpMeter[] = [
      { pump_id: 'p2', pump_number: 2, product: 'GASOLINE', reading: 45210.35, read_at: '2026-11-21T04:00:00Z' },
      { pump_id: 'p2', pump_number: 2, product: 'DIESEL', reading: 9100.5, read_at: '2026-11-21T08:00:00Z' },
    ];
    put.mockResolvedValue({ data: saved });
    const onDone = vi.fn();
    render(<SetIndexModal point={dual} meters={pumpMeters(dual, meters)!} onClose={vi.fn()} onDone={onDone} />);
    expect(screen.getByText(/The next shift opens from the index set here/)).toBeTruthy();
    expect((screen.getByLabelText('Gasoline index') as HTMLInputElement).value).toBe('45210.35');
    expect((screen.getByLabelText('Diesel index') as HTMLInputElement).value).toBe('');

    await userEvent.click(screen.getByRole('button', { name: 'Save index' }));
    expect(screen.getByText('Change an index to save it, or cancel.')).toBeTruthy();
    expect(put).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Diesel index'), '9100.5');
    await userEvent.type(screen.getByLabelText(/Reason/), ' Counter replaced ');
    await userEvent.click(screen.getByRole('button', { name: 'Save index' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(saved));
    expect(put).toHaveBeenCalledWith('/pumps/p2/meters', { meters: [{ product: 'DIESEL', reading: 9100.5 }], reason: 'Counter replaced' });
  });

  it('says when an open shift is on the pump, and does not let that fuel be set', async () => {
    const busy: PumpMeter[] = [
      { pump_id: 'p2', pump_number: 2, product: 'GASOLINE', reading: 45210.35, read_at: '2026-11-21T04:00:00Z', in_use: true },
      { pump_id: 'p2', pump_number: 2, product: 'DIESEL', reading: 9100, read_at: '2026-11-21T04:00:00Z', in_use: false },
    ];
    const { unmount } = render(<PointCard point={dual} {...props} canManage meters={busy} />);
    expect(screen.getByText('A shift is open on this pump. The index shown is where it started.')).toBeTruthy();
    unmount();

    put.mockReset();
    put.mockResolvedValue({ data: busy });
    const first = render(<SetIndexModal point={dual} meters={pumpMeters(dual, busy)!} onClose={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByText('A shift is open on Pump 2')).toBeTruthy();
    expect(screen.getByText('The gasoline index can be set once that shift ends.')).toBeTruthy();
    expect(screen.getByText('In use on an open shift, which opened at 45,210.35.')).toBeTruthy();
    expect((screen.getByLabelText('Gasoline index') as HTMLInputElement).disabled).toBe(true);
    // The other fuel, on no shift, can still be set.
    await userEvent.clear(screen.getByLabelText('Diesel index'));
    await userEvent.type(screen.getByLabelText('Diesel index'), '9200');
    await userEvent.click(screen.getByRole('button', { name: 'Save index' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/pumps/p2/meters', { meters: [{ product: 'DIESEL', reading: 9200 }] }));
    first.unmount();

    // Both fuels on a shift: nothing to save.
    render(<SetIndexModal point={dual} meters={busy.map((m) => ({ ...m, in_use: true }))} onClose={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByText('Its index can be set once that shift ends.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save index' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('says what the API refused', async () => {
    put.mockReset();
    put.mockRejectedValue(new Error('Pump #2 Gasoline is being used on an open shift. Set the index after that shift ends.'));
    render(<SetIndexModal point={dual} meters={pumpMeters(dual, meters)!} onClose={vi.fn()} onDone={vi.fn()} />);
    await userEvent.clear(screen.getByLabelText('Gasoline index'));
    await userEvent.type(screen.getByLabelText('Gasoline index'), '50000');
    await userEvent.click(screen.getByRole('button', { name: 'Save index' }));
    expect(await screen.findByText('Pump #2 Gasoline is being used on an open shift. Set the index after that shift ends.')).toBeTruthy();
  });
});

describe('adding a pump', () => {
  const options = async () => {
    await userEvent.click(screen.getByRole('combobox', { name: 'What it sells' }));
    return [...document.querySelectorAll('.ant-select-item-option')].map((o) => o.textContent);
  };

  it('starts on gasoline and diesel and sends both', async () => {
    get.mockResolvedValue({ data: { nextNumber: 3 } });
    post.mockResolvedValue({ data: {} });
    const onDone = vi.fn();
    render(<AddPointModal stationId="s1" open onClose={vi.fn()} onDone={onDone} />);
    expect(screen.getByText('Add a pump')).toBeTruthy();
    expect(screen.getByTitle('Gasoline and diesel')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('spinbutton', { name: 'Number' })).toHaveProperty('value', '3'));
    await userEvent.click(screen.getByRole('button', { name: 'Add pump' }));
    expect(post).toHaveBeenCalledWith('/pumps', { station_id: 's1', pump_number: 3, product_types: ['GASOLINE', 'DIESEL'] });
    expect(onDone).toHaveBeenCalled();
  });

  it('offers fuel only, with no connector or power to fill in', async () => {
    get.mockResolvedValue({ data: { nextNumber: 1 } });
    render(<AddPointModal stationId="s1" open onClose={vi.fn()} onDone={vi.fn()} />);
    expect(await options()).toEqual(['Gasoline and diesel', 'Gasoline', 'Diesel']);
    expect(screen.queryByRole('combobox', { name: 'Connector' })).toBeNull();
    expect(screen.queryByRole('spinbutton', { name: 'Rated power (kW)' })).toBeNull();
    expect(screen.queryByText('Does this charger connect to Relai?')).toBeNull();
  });

  it('says a charger is added with Connect a charger, and opens it for those who may', async () => {
    get.mockResolvedValue({ data: { nextNumber: 6 } });
    const onConnectCharger = vi.fn();
    const { rerender } = render(<AddPointModal stationId="s1" open onClose={vi.fn()} onDone={vi.fn()} onConnectCharger={onConnectCharger} />);
    expect(screen.getByText(/An EV charger is added with/).textContent).toBe('An EV charger is added with Connect a charger, so it reports its own meter.');
    await userEvent.click(screen.getByRole('button', { name: 'Connect a charger' }));
    expect(onConnectCharger).toHaveBeenCalled();

    rerender(<AddPointModal stationId="s1" open onClose={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByText(/An EV charger is added with/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect a charger' })).toBeNull();
  });

  it('does not let a fuel pump become a charger when editing it', async () => {
    render(<PumpProductField id="ps" value={['DIESEL']} onChange={vi.fn()} current={{ product_type: 'DIESEL' }} />);
    expect(await options()).toEqual(['Gasoline and diesel', 'Gasoline', 'Diesel']);
  });

  it('keeps an AC or DC ultra charger’s own product when editing it, but offers only EV charging', async () => {
    const onChange = vi.fn();
    const { unmount } = render(<PumpProductField id="ps" value={['EV_AC']} onChange={onChange} current={{ product_type: 'EV_AC' }} />);
    expect(screen.getByTitle('EV · AC (no longer offered)')).toBeTruthy();
    expect(await options()).toEqual(['EV charging', 'EV · AC (no longer offered)']);
    expect(document.querySelector('.ant-select-item-option-disabled')?.textContent).toBe('EV · AC (no longer offered)');
    await userEvent.click(screen.getByTitle('EV charging'));
    expect(onChange).toHaveBeenCalledWith(['EV_DC_FAST']);
    unmount();

    render(<PumpProductField id="pu" value={['EV_DC_ULTRA']} onChange={vi.fn()} current={{ product_types: ['EV_DC_ULTRA'] }} />);
    expect(screen.getByTitle('EV · DC ultra (no longer offered)')).toBeTruthy();
  });
});
