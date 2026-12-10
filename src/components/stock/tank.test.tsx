import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OpenRestock, Restock, TankLevel } from './data';

const get = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: vi.fn() },
}));

const {
  cancelRestock,
  checkReading,
  checkRestockDelivery,
  gapText,
  getRestocks,
  getTank,
  noteGapText,
  recordRestockDelivery,
  recordRestockReading,
  restockTitle,
  sinceText,
  sourceLabel,
  startRestock,
} = await import('./data');
const { CancelRestockDrawer, PauseRestockDrawer, RestockDeliveryDrawer, RestockReadingDrawer, RestocksTable, TankCard } =
  await import('./tank');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

/** 10 Dec 2026, 16:00 in Kigali. */
const NOW = Date.parse('2026-12-10T14:00:00Z');

const tank = (over: Partial<TankLevel> = {}): TankLevel => ({
  product: 'GASOLINE',
  unit: 'L',
  level: 1980,
  last_reading: { quantity: 2000, occurred_at: '2026-12-10T04:00:00Z', source: 'shift_opening' },
  sold_since_reading: 20,
  delivered_since_reading: 0,
  restock: null,
  ...over,
});
const paused: OpenRestock = {
  id: 'r1',
  status: 'paused',
  started_at: '2026-12-10T12:05:00Z',
  reading_before: 1200,
  delivered_quantity: null,
};
const awaiting: OpenRestock = { ...paused, status: 'awaiting_reading', delivered_quantity: 8000 };
const restock = (over: Partial<Restock> = {}): Restock => ({
  id: 'r1',
  station_id: 's1',
  product: 'GASOLINE',
  status: 'done',
  started_at: '2026-12-10T12:05:00Z',
  started_by_name: 'Claudine Mukamana',
  reading_before: 1200,
  delivered_quantity: 8000,
  supplier: 'Kivu Fuels',
  reference: 'DN-4471',
  reading_after: 9162,
  received: 7962,
  note_difference: -38,
  delivered_at: '2026-12-10T12:40:00Z',
  completed_at: '2026-12-10T12:55:00Z',
  cancelled_at: null,
  cancel_reason: null,
  ...over,
});

function card(t: TankLevel, canRecord = true) {
  const on = { onCount: vi.fn(), onPause: vi.fn(), onDelivery: vi.fn(), onReading: vi.fn(), onCancel: vi.fn() };
  render(<TankCard tank={t} lastDelivery={null} canRecord={canRecord} now={NOW} {...on} />);
  return { card: screen.getByRole('article', { name: `${t.product === 'DIESEL' ? 'Diesel' : 'Gasoline'} tank` }), ...on };
}

describe('tank and restock API', () => {
  it('reads the tanks and the restocks', async () => {
    get.mockResolvedValue({ data: { station_id: 's1', products: [] } });
    await getTank('s1');
    expect(get).toHaveBeenCalledWith('/stock/s1/tank');
    get.mockResolvedValue({ data: [] });
    await getRestocks('s1', 'all');
    expect(get).toHaveBeenLastCalledWith('/stock/s1/restocks', { params: { status: 'all' } });
  });

  it('starts, delivers, reads and cancels a restock on its routes', async () => {
    post.mockResolvedValue({ data: restock() });
    await startRestock({ station_id: 's1', product: 'DIESEL', reading_before: 0 });
    expect(post).toHaveBeenLastCalledWith('/stock/restocks', { station_id: 's1', product: 'DIESEL', reading_before: 0 });
    await recordRestockDelivery('r1', { quantity: 8000, reference: 'DN-1' });
    expect(post).toHaveBeenLastCalledWith('/stock/restocks/r1/delivery', { quantity: 8000, reference: 'DN-1' });
    await recordRestockReading('r1', 9162);
    expect(post).toHaveBeenLastCalledWith('/stock/restocks/r1/reading', { reading: 9162 });
    await cancelRestock('r1', 'No tanker today');
    expect(post).toHaveBeenLastCalledWith('/stock/restocks/r1/cancel', { reason: 'No tanker today' });
  });
});

describe('tank wording', () => {
  it('says a gap plainly: short when fuel left without a sale', () => {
    expect(gapText(-38)).toBe('38.0 L short');
    expect(gapText(12)).toBe('12.0 L over');
    expect(gapText(0.01)).toBe('None');
    expect(noteGapText(-38)).toBe('38.0 L short of the note');
    expect(noteGapText(5)).toBe('5.0 L over the note');
    expect(noteGapText(0)).toBe('Matches the note');
    expect(noteGapText(0, true)).toBe('matches the note');
  });

  it('gives the pause time in Kigali, with the day when it is not today', () => {
    expect(sinceText('2026-12-10T12:05:00Z', NOW)).toBe('since 14:05');
    expect(sinceText('2026-12-07T12:05:00Z', NOW)).toBe('since Mon 7 Dec, 14:05');
    expect(restockTitle('GASOLINE', paused, NOW)).toBe('Gasoline sales paused for restock since 14:05');
    expect(restockTitle('DIESEL', awaiting, NOW)).toBe('Diesel sales paused until the new reading is recorded');
  });

  it('names where a reading came from, an old row being a stock count', () => {
    expect(sourceLabel('shift_closing')).toBe('Shift closing');
    expect(sourceLabel('restock_after')).toBe('After a restock');
    expect(sourceLabel(null)).toBe('Stock count');
  });

  it('takes 0 as an empty tank and refuses a blank or a word', () => {
    expect(checkReading('0')).toEqual({ reading: 0 });
    expect(checkReading('1,200.5')).toEqual({ reading: 1200.5 });
    expect(checkReading('').problem).toBe('Enter the litres the tank shows. Enter 0 if it is empty.');
    expect(checkReading('full').problem).toBe('Enter a number, such as 1200 or 1200.5.');
    expect(checkReading('2000000').problem).toBe('A reading can be at most 1,000,000 L. Check the figure.');
  });

  it('checks a restock delivery like any delivery, without a product or time', () => {
    const draft = { quantity: '8,000', supplier: ' Kivu Fuels ', reference: '', cost: '9,600,000', note: '' };
    expect(checkRestockDelivery(draft)).toEqual({
      problems: {},
      body: { quantity: 8000, supplier: 'Kivu Fuels', cost_rwf: 9600000 },
    });
    expect(checkRestockDelivery({ ...draft, quantity: '0' }).problems.quantity).toBe('Enter a quantity above 0.');
    expect(checkRestockDelivery({ ...draft, cost: '1,200.50' }).problems.cost).toBe(
      'Enter the total in whole RWF, such as 9,600,000.',
    );
  });
});

describe('TankCard', () => {
  it('shows the litres left, the last reading and where it came from', () => {
    const { card: c } = card(tank());
    expect(within(c).getByText('1,980.0')).toBeTruthy();
    expect(c.textContent).toContain('Read Thu 10 Dec, 06:00 · Shift opening');
    expect(c.textContent).toContain('2,000.0 L');
    expect(c.textContent).toContain('−20.0 L');
    expect(c.textContent).toContain('None recorded');
  });

  it('offers a manager the pause for a restock', async () => {
    const { card: c, onPause } = card(tank());
    await userEvent.click(within(c).getByRole('button', { name: 'Pause for restock' }));
    expect(onPause).toHaveBeenCalledOnce();
  });

  it('while paused, says since when and offers the delivery or cancelling', async () => {
    const { card: c, onDelivery, onCancel } = card(tank({ restock: paused }));
    expect(within(c).getByText('Sales paused')).toBeTruthy();
    expect(within(c).getByText('Gasoline sales paused for restock since 14:05')).toBeTruthy();
    expect(c.textContent).toContain('Reading before the tanker: 1,200.0 L.');
    expect(within(c).queryByRole('button', { name: 'Pause for restock' })).toBeNull();
    expect(within(c).queryByRole('button', { name: 'Record reading' })).toBeNull();
    await userEvent.click(within(c).getByRole('button', { name: 'Record delivery' }));
    expect(onDelivery).toHaveBeenCalledWith(paused);
    await userEvent.click(within(c).getByRole('button', { name: 'Cancel restock' }));
    expect(onCancel).toHaveBeenCalledWith(paused);
  });

  it('after the delivery, waits for an attendant and lets a manager record the reading', async () => {
    const { card: c, onReading } = card(tank({ restock: awaiting }));
    expect(within(c).getByText('Needs a reading')).toBeTruthy();
    expect(within(c).getByText('Waiting for the new reading from an attendant')).toBeTruthy();
    expect(c.textContent).toContain('8,000.0 L delivered.');
    expect(within(c).queryByRole('button', { name: 'Cancel restock' })).toBeNull();
    await userEvent.click(within(c).getByRole('button', { name: 'Record reading' }));
    expect(onReading).toHaveBeenCalledWith(awaiting);
  });

  it('is read-only for the platform admin, the restock status still shown', () => {
    const { card: c } = card(tank({ restock: paused }), false);
    expect(within(c).getByText('Gasoline sales paused for restock since 14:05')).toBeTruthy();
    expect(within(c).queryAllByRole('button')).toHaveLength(0);
  });

  it('says a tank never read is unknown, not 0', () => {
    const { card: c } = card(
      tank({ product: 'DIESEL', level: null, last_reading: null, sold_since_reading: null, delivered_since_reading: null }),
    );
    expect(c.textContent).toContain('Unknown');
    expect(c.textContent).toContain('Not read');
    expect(within(c).getByRole('button', { name: 'Record a stock count' })).toBeTruthy();
  });
});

describe('restock forms', () => {
  it('pauses with the reading before the tanker, saying what carries on', async () => {
    post.mockResolvedValueOnce({ data: restock({ status: 'paused' }) });
    const done = vi.fn();
    render(<PauseRestockDrawer stationId="s1" product="GASOLINE" onClose={vi.fn()} onDone={done} />);
    const panel = screen.getByRole('dialog', { name: 'Pause gasoline for restock' });
    expect(document.getElementById(panel.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Gasoline sales at this station stop until the new tank reading is recorded. Diesel and EV charging carry on.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Pause sales' }));
    expect(screen.getByText('Enter the litres the tank shows. Enter 0 if it is empty.')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Tank reading before the tanker, litres'), '1,200');
    await userEvent.type(screen.getByLabelText('Note · optional'), 'Tanker at the gate');
    await userEvent.click(screen.getByRole('button', { name: 'Pause sales' }));
    expect(post).toHaveBeenCalledWith('/stock/restocks', {
      station_id: 's1',
      product: 'GASOLINE',
      reading_before: 1200,
      note: 'Tanker at the gate',
    });
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }));
  });

  it('shows the API refusing a second restock and stays open', async () => {
    post.mockRejectedValueOnce(new Error('A restock is already open for gasoline at this station.'));
    const done = vi.fn();
    render(<PauseRestockDrawer stationId="s1" product="GASOLINE" onClose={vi.fn()} onDone={done} />);
    await userEvent.type(screen.getByLabelText('Tank reading before the tanker, litres'), '0');
    await userEvent.click(screen.getByRole('button', { name: 'Pause sales' }));
    expect(await screen.findByText('A restock is already open for gasoline at this station.')).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
  });

  it('records the delivery note with the shared delivery fields', async () => {
    post.mockResolvedValueOnce({ data: restock({ status: 'awaiting_reading' }) });
    render(<RestockDeliveryDrawer product="GASOLINE" restock={paused} onClose={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'Record gasoline delivery' })).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Litres on the delivery note'), '8000');
    await userEvent.type(screen.getByLabelText('Total cost, RWF · optional'), '9,600,000');
    expect(screen.getByText('RWF 1,200 per litre. Only managers see costs.')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Supplier · optional'), 'Kivu Fuels');
    await userEvent.type(screen.getByLabelText('Delivery note number · optional'), 'DN-4471');
    await userEvent.click(screen.getByRole('button', { name: 'Record delivery' }));
    expect(post).toHaveBeenCalledWith('/stock/restocks/r1/delivery', {
      quantity: 8000,
      supplier: 'Kivu Fuels',
      reference: 'DN-4471',
      cost_rwf: 9600000,
    });
  });

  it('shows what went in against the note as the reading is typed, then records it', async () => {
    post.mockResolvedValueOnce({ data: restock() });
    render(<RestockReadingDrawer product="GASOLINE" restock={awaiting} onClose={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByText('On the delivery note')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Tank reading now, litres'), '9162');
    expect(screen.getByText('7,962.0 L went in: 38.0 L short of the note.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Record reading' }));
    expect(post).toHaveBeenCalledWith('/stock/restocks/r1/reading', { reading: 9162 });
  });

  it('cancels only with a reason', async () => {
    post.mockResolvedValueOnce({ data: restock({ status: 'cancelled' }) });
    const done = vi.fn();
    render(<CancelRestockDrawer product="DIESEL" restock={paused} onClose={vi.fn()} onDone={done} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel restock' }));
    expect(screen.getByText('Give a reason of at least 5 characters, so the next person knows why.')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Reason'), 'The tanker did not come');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel restock' }));
    expect(post).toHaveBeenCalledWith('/stock/restocks/r1/cancel', { reason: 'The tanker did not come' });
    expect(done).toHaveBeenCalledOnce();
  });
});

describe('RestocksTable', () => {
  it('shows before, the note, after, what went in and the gap against the note', () => {
    render(
      <RestocksTable
        rows={[
          restock(),
          restock({
            id: 'r2',
            product: 'DIESEL',
            status: 'cancelled',
            delivered_quantity: null,
            supplier: null,
            reference: null,
            reading_after: null,
            received: null,
            note_difference: null,
            cancel_reason: 'The tanker did not come',
          }),
        ]}
      />,
    );
    const [, done, cancelled] = screen.getAllByRole('row');
    expect(done.textContent).toContain('1,200.0 L');
    expect(done.textContent).toContain('8,000.0 L');
    expect(done.textContent).toContain('Kivu Fuels · DN-4471');
    expect(done.textContent).toContain('9,162.0 L');
    expect(done.textContent).toContain('7,962.0 L');
    expect(within(done).getByText('38.0 L short of the note').className).toContain('text-danger');
    expect(cancelled.textContent).toContain('Cancelled');
    expect(cancelled.textContent).toContain('The tanker did not come');
  });
});
