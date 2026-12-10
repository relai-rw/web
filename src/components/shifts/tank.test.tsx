import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { ShiftTank } from '@/types';

const get = vi.fn();
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), patch: vi.fn() } }));

const { ShiftTankBlock, restockLine, useShiftTanks } = await import('./tank');

beforeEach(() => get.mockReset());

const gasoline = (over: Partial<ShiftTank> = {}): ShiftTank => ({
  product: 'GASOLINE',
  unit: 'L',
  opening: 2000,
  closing: 9100,
  sold: 62,
  delivered: 8000,
  expected_closing: 9138,
  difference: -38,
  closing_status: 'RECORDED',
  restocks: [
    { id: 'r1', reading_before: 1200, delivered_quantity: 8000, reading_after: 9162, received: 7962, note_difference: -38 },
  ],
  ...over,
});
const diesel = (over: Partial<ShiftTank> = {}): ShiftTank => ({
  product: 'DIESEL',
  unit: 'L',
  opening: 3000,
  closing: null,
  sold: 140,
  delivered: 0,
  expected_closing: 2860,
  difference: null,
  closing_status: 'MISSING_AUTO_CLOSED',
  restocks: [],
  ...over,
});

describe('ShiftTankBlock', () => {
  it('shows each fuel from opening to closing, and says a gap plainly', () => {
    render(<ShiftTankBlock tanks={[gasoline(), diesel()]} />);
    const g = screen.getByRole('region', { name: 'Gasoline tank' });
    for (const text of ['2,000.0 L', '62.0 L', '8,000.0 L', '9,138.0 L', '9,100.0 L']) expect(g.textContent).toContain(text);
    expect(within(g).getAllByText('38.0 L short')[0].className).toContain('text-danger');
    expect(g.textContent).toContain(
      'Restock: 1,200.0 L before, 8,000.0 L on the delivery note, 9,162.0 L after. 7,962.0 L went in, 38.0 L short of the note.',
    );
    const d = screen.getByRole('region', { name: 'Diesel tank' });
    expect(d.textContent).toContain('Missing, closed automatically');
    expect(d.textContent).toContain('Unknown');
  });

  it('shows only the fuels asked for, and nothing without them', () => {
    const { container } = render(<ShiftTankBlock tanks={[gasoline(), diesel()]} products={['DIESEL']} />);
    expect(screen.queryByRole('region', { name: 'Gasoline tank' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Diesel tank' })).toBeTruthy();
    container.remove();
    const empty = render(<ShiftTankBlock tanks={[gasoline()]} products={['DIESEL']} />);
    expect(empty.container.textContent).toBe('');
  });

  it('says no difference rather than a zero gap, and a restock not finished', () => {
    render(<ShiftTankBlock tanks={[gasoline({ difference: 0, restocks: [] })]} />);
    expect(screen.getByText('No difference')).toBeTruthy();
    expect(restockLine({ id: 'r', reading_before: 500, delivered_quantity: null, reading_after: null, received: null, note_difference: null })).toBe(
      'Restock not finished: 500.0 L before.',
    );
    expect(restockLine({ id: 'r', reading_before: 500, delivered_quantity: 4000, reading_after: 4500, received: 4000, note_difference: 0 })).toBe(
      'Restock: 500.0 L before, 4,000.0 L on the delivery note, 4,500.0 L after. 4,000.0 L went in, matches the note.',
    );
  });
});

describe('useShiftTanks', () => {
  function View({ ids }: { ids: string[] }) {
    const tanks = useShiftTanks(ids);
    return <p>{ids.map((id) => `${id}:${tanks[id] === undefined ? 'loading' : tanks[id] === null ? 'none' : tanks[id]!.length}`).join(' ')}</p>;
  }

  it('reads each shift summary, a legacy shift or a failure having no tanks', async () => {
    // Asked for in id order: gone, new, old.
    get
      .mockRejectedValueOnce(new Error('Shift not found'))
      .mockResolvedValueOnce({ data: { tank_readings: [], tank: [gasoline(), diesel()] } })
      .mockResolvedValueOnce({ data: { totals: {} } });
    render(<View ids={['new', 'old', 'gone']} />);
    expect(screen.getByText('new:loading old:loading gone:loading')).toBeTruthy();
    expect(await screen.findByText('new:2 old:none gone:none')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/shifts/new/summary');
  });
});
