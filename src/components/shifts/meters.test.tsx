import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ShiftIndexBlock, openingNote, shiftIndexRows, type ShiftMeterSummary } from './meters';

const summary: ShiftMeterSummary = {
  meter_readings: [
    { pump_id: 'p2', product_type: 'DIESEL', unit: 'L', opening_reading: '9100.00', closing_reading: null, expected_opening: '9100.00', by_product: true, pumps: { pump_number: 2, product_types: ['GASOLINE', 'DIESEL'] } },
    { pump_id: 'p2', product_type: 'GASOLINE', unit: 'L', opening_reading: '4512.40', closing_reading: '4712.40', expected_opening: '4500.00', by_product: true, pumps: { pump_number: 2, product_types: ['GASOLINE', 'DIESEL'] } },
    { pump_id: 'p4', product_type: 'EV_DC_FAST', unit: 'KWH', opening_reading: 100, closing_reading: 140, pumps: { pump_number: 4 } },
  ],
  pump_variance: [
    { pump_id: 'p2', pump_number: 2, product_type: 'DIESEL', unit: 'L', opening_reading: 9100, closing_reading: null, metered_quantity: null, sold_quantity: 40, variance: null, closing_status: 'MISSING' },
    { pump_id: 'p2', pump_number: 2, product_type: 'GASOLINE', unit: 'L', opening_reading: 4512.4, closing_reading: 4712.4, metered_quantity: 200, sold_quantity: 196.8, variance: 3.2, closing_status: 'RECORDED' },
    { pump_id: 'p4', pump_number: 4, product_type: 'EV_DC_FAST', unit: 'KWH', opening_reading: 100, closing_reading: 140, metered_quantity: 40, sold_quantity: 40, variance: 0, closing_status: 'RECORDED' },
  ],
};

describe('shiftIndexRows', () => {
  it('gives one row per pump and fuel, Gasoline first, and leaves chargers out', () => {
    const rows = shiftIndexRows(summary);
    expect(rows.map((r) => r.label)).toEqual(['Pump 2 · Gasoline', 'Pump 2 · Diesel']);
    expect(rows[0]).toMatchObject({ opening: 4512.4, closing: 4712.4, expectedOpening: 4500, metered: 200, sold: 196.8, difference: 3.2 });
    // Opened where the last shift closed: nothing to say.
    expect(rows[1].expectedOpening).toBeNull();
  });

  it('reads the lists under the names the contract gives them too', () => {
    const rows = shiftIndexRows({ shift_meter_readings: summary.meter_readings, meter_variance: { pumps: summary.pump_variance } });
    expect(rows.map((r) => r.label)).toEqual(['Pump 2 · Gasoline', 'Pump 2 · Diesel']);
  });

  it('names a dual pump read once for both fuels by its number alone, and has nothing for a shift without readings', () => {
    const legacy = shiftIndexRows({
      meter_readings: [{ pump_id: 'p2', product_type: 'GASOLINE', unit: 'L', opening_reading: 10, closing_reading: 30, pumps: { pump_number: 2, product_types: ['GASOLINE', 'DIESEL'] } }],
    });
    expect(legacy.map((r) => r.label)).toEqual(['Pump 2']);
    expect(legacy[0].metered).toBe(20);
    expect(shiftIndexRows({})).toEqual([]);
    expect(shiftIndexRows(null)).toEqual([]);
  });
});

describe('ShiftIndexBlock', () => {
  it('shows each index from opening to closing, the gap, and an opening that differs from the last closing', () => {
    render(<ShiftIndexBlock rows={shiftIndexRows(summary)} />);
    const g = screen.getByRole('region', { name: 'Pump 2 · Gasoline' });
    for (const text of ['4,512.40', '4,712.40', '200.00 L', '196.80 L', '3.20 L short']) expect(g.textContent).toContain(text);
    expect(g.textContent).toContain('Opened at 4,512.40. The last shift closed at 4,500.00, so 12.40 L moved between shifts.');
    const d = screen.getByRole('region', { name: 'Pump 2 · Diesel' });
    expect(d.textContent).toContain('Not read yet');
    expect(d.textContent).toContain('Unknown');
    expect(d.textContent).not.toContain('moved between shifts');
  });

  it('renders nothing without rows, and no note without an expected opening', () => {
    const { container } = render(<ShiftIndexBlock rows={[]} />);
    expect(container.textContent).toBe('');
    expect(openingNote({ opening: 10, expectedOpening: null })).toBeNull();
  });
});
