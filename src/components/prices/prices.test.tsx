import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fromKigaliWall, nextSixAm, toKigaliWall } from './data';
import { PriceCard, SchedulePanel, whenLabel } from './views';

describe('Kigali times for price changes', () => {
  it('reads and writes wall time in Kigali, whatever the browser', () => {
    expect(fromKigaliWall('2026-11-22T06:00')).toBe('2026-11-22T04:00:00.000Z');
    expect(toKigaliWall('2026-11-22T04:00:00.000Z')).toBe('2026-11-22T06:00');
  });

  it('offers the next 06:00', () => {
    expect(nextSixAm(Date.parse('2026-11-21T10:00:00Z'))).toBe('2026-11-22T06:00');
    expect(nextSixAm(Date.parse('2026-11-21T02:00:00Z'))).toBe('2026-11-21T06:00');
  });

  it('says when in words', () => {
    const now = Date.parse('2026-11-21T10:00:00Z');
    expect(whenLabel('2026-11-22T04:00:00.000Z', now)).toBe('at 06:00 tomorrow');
    expect(whenLabel('2026-11-21T14:00:00.000Z', now)).toBe('at 16:00 today');
  });
});

describe('SchedulePanel', () => {
  const current = { GASOLINE: { id: 'g', product_type: 'GASOLINE', unit: 'L', price_per_unit: 1633, effective_at: '2026-11-01T04:00:00Z' } };

  it('shows the change against the current price and schedules it at the chosen Kigali time', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SchedulePanel draft={{ editing: null, product: 'GASOLINE' }} current={current} canEdit onProduct={vi.fn()} onSave={onSave} onCancelChange={vi.fn()} onDone={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/New price, RWF per litre/), '1650');
    expect(screen.getByText('Current price 1,633 · change +17 (1.0%)')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Schedule change' }));
    expect(onSave).toHaveBeenCalledWith({ product: 'GASOLINE', price: 1650, effectiveAt: expect.stringMatching(/T04:00:00\.000Z$/) });
  });

  it('changes the price now when asked', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SchedulePanel draft={{ editing: null, product: 'GASOLINE' }} current={current} canEdit onProduct={vi.fn()} onSave={onSave} onCancelChange={vi.fn()} onDone={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/New price, RWF per litre/), '1640');
    await userEvent.click(screen.getByText('Now'));
    await userEvent.click(screen.getByRole('button', { name: 'Change price now' }));
    expect(onSave).toHaveBeenCalledWith({ product: 'GASOLINE', price: 1640, effectiveAt: null });
  });

  it('refuses the price already in force', async () => {
    const onSave = vi.fn();
    render(<SchedulePanel draft={{ editing: null, product: 'GASOLINE' }} current={current} canEdit onProduct={vi.fn()} onSave={onSave} onCancelChange={vi.fn()} onDone={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/New price, RWF per litre/), '1633');
    await userEvent.click(screen.getByRole('button', { name: 'Schedule change' }));
    expect(screen.getByText('That is already the price.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('PriceCard', () => {
  const row = { id: 'g', product_type: 'GASOLINE', unit: 'L', price_per_unit: 1633, effective_at: '2026-11-01T04:00:00Z' };

  it('shows a pencil only to someone who can change the price', () => {
    const { container, rerender } = render(<PriceCard product="GASOLINE" row={row} selected={false} editable onPick={vi.fn()} />);
    expect(container.querySelector('svg.lucide-pencil')).toBeTruthy();
    rerender(<PriceCard product="GASOLINE" row={row} selected={false} onPick={vi.fn()} />);
    expect(container.querySelector('svg.lucide-pencil')).toBeNull();
  });

  it('opens its product in the form', async () => {
    const onPick = vi.fn();
    render(<PriceCard product="GASOLINE" row={row} selected={false} editable onPick={onPick} />);
    await userEvent.click(screen.getByRole('button', { pressed: false }));
    expect(onPick).toHaveBeenCalledTimes(1);
  });
});

describe('SchedulePanel buttons', () => {
  it('says Cancel, not Clear, for a new change', () => {
    const current = { GASOLINE: { id: 'g', product_type: 'GASOLINE', unit: 'L', price_per_unit: 1633, effective_at: '2026-11-01T04:00:00Z' } };
    render(<SchedulePanel draft={{ editing: null, product: 'GASOLINE' }} current={current} canEdit onProduct={vi.fn()} onSave={vi.fn()} onCancelChange={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });
});

describe('EV · AC, no longer sold', () => {
  const ac = { id: 'a', product_type: 'EV_AC', unit: 'KWH', price_per_unit: 250, effective_at: '2026-10-01T04:00:00Z' };
  const options = async () => {
    await userEvent.click(screen.getByRole('combobox', { name: 'Product' }));
    return [...document.querySelectorAll('.ant-select-item-option')].map((o) => o.textContent);
  };

  it('is not offered for a new price', async () => {
    render(<SchedulePanel draft={{ editing: null, product: 'GASOLINE' }} current={{}} canEdit onProduct={vi.fn()} onSave={vi.fn()} onCancelChange={vi.fn()} onDone={vi.fn()} />);
    expect(await options()).toEqual(['Gasoline', 'Diesel', 'EV charging']);
  });

  it('starts a new change on a product still sold, even after editing an AC one', () => {
    render(<SchedulePanel draft={{ editing: null, product: 'EV_AC' }} current={{}} canEdit onProduct={vi.fn()} onSave={vi.fn()} onCancelChange={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByTitle('Gasoline')).toBeTruthy();
  });

  it('keeps an AC change already scheduled by name, so it can still be edited or cancelled', () => {
    render(<SchedulePanel draft={{ editing: ac, product: 'EV_AC' }} current={{}} canEdit onProduct={vi.fn()} onSave={vi.fn()} onCancelChange={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByTitle('EV · AC')).toBeTruthy();
  });

  it('still shows its last price, as a card that sets nothing', () => {
    render(<PriceCard product="EV_AC" row={ac} selected={false} editable onPick={vi.fn()} />);
    expect(screen.getByText('EV · AC')).toBeTruthy();
    expect(screen.getByText(/no longer sold/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('EV charging, the one EV product', () => {
  const ultra = { id: 'u', product_type: 'EV_DC_ULTRA', unit: 'KWH', price_per_unit: 480, effective_at: '2026-10-01T04:00:00Z' };

  it('is priced per kWh under its own name', () => {
    const row = { id: 'e', product_type: 'EV_DC_FAST', unit: 'KWH', price_per_unit: 380, effective_at: '2026-10-01T04:00:00Z' };
    render(<PriceCard product="EV_DC_FAST" row={row} selected={false} editable onPick={vi.fn()} />);
    expect(screen.getByText('EV charging')).toBeTruthy();
    expect(screen.getByText('EV')).toBeTruthy();
    expect(screen.getByRole('button')).toBeTruthy();
  });

  it('shows an old DC ultra price as no longer sold, and keeps a scheduled DC ultra change by name', () => {
    const { unmount } = render(<PriceCard product="EV_DC_ULTRA" row={ultra} selected={false} editable onPick={vi.fn()} />);
    expect(screen.getByText('EV · DC ultra')).toBeTruthy();
    expect(screen.getByText(/no longer sold/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    unmount();

    render(<SchedulePanel draft={{ editing: ultra, product: 'EV_DC_ULTRA' }} current={{}} canEdit onProduct={vi.fn()} onSave={vi.fn()} onCancelChange={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByTitle('EV · DC ultra')).toBeTruthy();
  });
});
