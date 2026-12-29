import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentTable, PumpTable, ResolvePanel, ShiftPanel, TankTable, expectedNote, meterVariance, movedText, paymentMeta } from './views';
import type { PumpLine, PumpShifts, Report, ReportTank } from './types';

const line = (over: Partial<PumpLine>): PumpLine => ({
  pumpId: 'p1',
  pumpNumber: 1,
  productType: 'GASOLINE',
  unit: 'L',
  quantity: 512,
  expectedRevenue: 836752,
  expectedBasis: 'metered',
  recordedRevenue: 836096,
  difference: -653,
  outcome: 'matched',
  reviewReason: null,
  openingReading: 12450.5,
  closingReading: 12962.9,
  meteredQuantity: 512.4,
  volumeDifference: -0.4,
  readingsComplete: true,
  outOfService: false,
  resolution: null,
  ...over,
});

const pump2 = line({
  pumpId: 'p2',
  pumpNumber: 2,
  productType: 'DIESEL',
  quantity: 271.2,
  meteredQuantity: 274.4,
  volumeDifference: -3.2,
  difference: -5168,
  outcome: 'review',
  reviewReason: 'variance',
});

const report = (lines: PumpLine[]): Report => ({
  id: 'r',
  stationId: 's',
  date: '2026-11-20',
  expectedRevenue: 1279913,
  recordedRevenue: 1274092,
  difference: -5821,
  expectedBasis: 'metered',
  status: 'DISCREPANCY',
  pumpBreakdown: lines,
  paymentBreakdown: [],
  attendantBreakdown: [],
  totalLiters: 783.2,
  totalKwh: 0,
  totalTransactions: 98,
  shiftCount: 2,
  volumeDifference: { liters: -3.6, kwh: 0 },
  tolerance: 0.5,
  unresolvedCount: 1,
  decisions: [],
  reviewedAt: null,
  reviewedBy: null,
  generatedAt: '2026-11-20T22:00:00Z',
});

const shifts: PumpShifts = {
  pumpId: 'p2',
  pumpNumber: 2,
  label: 'Pump 2',
  unit: 'L',
  date: '2026-11-20',
  shifts: [
    { shiftId: 'm', attendant: { id: 'e', name: 'Eric Niyonzima' }, startedAt: '2026-11-20T04:00:00Z', endedAt: '2026-11-20T12:02:00Z', shiftOpen: false, openingReading: 8320.2, closingReading: 8478.2, meteredQuantity: 158, recordedQuantity: 154.8, sales: 34, recordedRevenue: 250002, volumeDifference: -3.2, readingsComplete: true },
    { shiftId: 'e', attendant: { id: 'a', name: 'Aline Uwase' }, startedAt: '2026-11-20T12:02:00Z', endedAt: '2026-11-20T20:05:00Z', shiftOpen: false, openingReading: 8478.2, closingReading: 8594.6, meteredQuantity: 116.4, recordedQuantity: 116.4, sales: 34, recordedRevenue: 187986, volumeDifference: 0, readingsComplete: true },
  ],
};

describe('PumpTable', () => {
  it('shows each pump with its gap signed as the design does, and the station total', () => {
    render(<PumpTable report={report([pump2, line({})])} selected="p2" onSelect={vi.fn()} />);
    const [, first, second, total] = screen.getAllByRole('row');
    expect(within(first).getByRole('rowheader').textContent).toContain('Pump 2');
    expect(first.textContent).toContain('−3.2 L');
    expect(first.textContent).toContain('−5,168');
    expect(first.textContent).toContain('Review');
    expect(second.textContent).toContain('Matched');
    expect(total.textContent).toContain('Station total');
    expect(total.textContent).toContain('786.8 L');
    expect(total.textContent).toContain('−3.6 L');
  });

  it("names a charger's connector by its charger, as the charge screens do", () => {
    const connector = line({ pumpId: 'p9', pumpNumber: 9, productType: 'EV_DC_FAST', unit: 'KWH', chargerName: 'Charger 8', connectorId: 2 });
    const byHand = line({ pumpId: 'p4', pumpNumber: 4, productType: 'EV_DC_FAST', unit: 'KWH' });
    render(<PumpTable report={report([connector, byHand])} selected={null} onSelect={vi.fn()} />);
    const [, first, second] = screen.getAllByRole('row');
    expect(within(first).getByRole('rowheader').textContent).toContain('Charger 8 · connector 2');
    expect(within(second).getByRole('rowheader').textContent).toContain('Charger 4');
  });

  it('tags a dual pump with both fuels on its one line', () => {
    render(<PumpTable report={report([line({ productTypes: ['GASOLINE', 'DIESEL'] }), pump2])} selected={null} onSelect={vi.fn()} />);
    const [, dual, single] = screen.getAllByRole('row');
    expect(within(dual).getByText('GAS')).toBeTruthy();
    expect(within(dual).getByText('DSL')).toBeTruthy();
    expect(within(single).queryByText('GAS')).toBeNull();
    expect(within(single).getByText('DSL')).toBeTruthy();
  });

  it('lets a pump be chosen for the detail below', async () => {
    const onSelect = vi.fn();
    render(<PumpTable report={report([pump2, line({})])} selected="p2" onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('button', { name: /Pump 1/ }));
    expect(onSelect).toHaveBeenCalledWith('p1');
    expect(screen.getByRole('button', { name: /Pump 2/ }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('PumpTable by index', () => {
  const dual = line({
    pumpId: 'p3',
    pumpNumber: 3,
    productTypes: ['GASOLINE', 'DIESEL'],
    openingReading: null,
    closingReading: null,
    quantity: 300,
    meteredQuantity: 315.6,
    volumeDifference: -15.6,
    outcome: 'review',
    reviewReason: 'off_shift',
    meters: [
      { product: 'GASOLINE', opening: 45210.35, closing: 45410.35, metered: 200, sold: 200, difference: 0, offShift: 12.4 },
      { product: 'DIESEL', opening: 9100, closing: 9215.6, metered: 115.6, sold: 100, difference: 15.6, offShift: 0 },
    ],
  });

  it('gives a dual pump a row per fuel under its own: indexes, litres by index, litres sold, the gap, and what moved between shifts', () => {
    render(<PumpTable report={report([dual, pump2])} selected={null} onSelect={vi.fn()} />);
    const [, pump, gasoline, diesel, older] = screen.getAllByRole('row');
    expect(within(pump).getByRole('rowheader').textContent).toContain('Pump 3');
    expect(pump.textContent).toContain('315.60 L');
    expect(pump.textContent).toContain('−15.60 L');
    expect(within(pump).getByText('Index moved between shifts')).toBeTruthy();

    expect(within(gasoline).getByRole('rowheader').textContent).toBe('Gasoline on Pump 3');
    for (const text of ['45,210.35', '45,410.35', '200.00 L', '0.00 L', '12.40 L moved between shifts']) expect(gasoline.textContent).toContain(text);
    expect(within(gasoline).getByText('12.40 L moved between shifts').className).toContain('text-danger');

    expect(within(diesel).getByRole('rowheader').textContent).toBe('Diesel on Pump 3');
    for (const text of ['9,100.00', '9,215.60', '115.60 L', '100.00 L']) expect(diesel.textContent).toContain(text);
    // Signed as the column is: recorded less metered.
    expect(within(diesel).getByText('−15.60 L').className).toContain('text-danger');
    expect(diesel.textContent).not.toContain('moved between shifts');

    // A line without indexes reads as before.
    expect(within(older).getByRole('rowheader').textContent).toContain('Pump 2');
    expect(older.textContent).toContain('−3.2 L');
    expect(screen.getByText(/Fuel pumps are read by index/)).toBeTruthy();
  });

  it("reads a one-fuel pump's index on its own row", async () => {
    const onSelect = vi.fn();
    const single = line({
      openingReading: 12450.5,
      closingReading: 12962.9,
      meters: [{ product: 'GASOLINE', opening: 12450.5, closing: 12962.9, metered: 512.4, sold: 512, difference: 0.4, offShift: -0.3 }],
    });
    render(<PumpTable report={report([single])} selected={null} onSelect={onSelect} />);
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(3);
    for (const text of ['12,450.50', '12,962.90', '512.40 L', '512.00 L', '−0.40 L']) expect(rows[1].textContent).toContain(text);
    expect(within(rows[1]).getByText('0.30 L moved between shifts').className).toContain('text-text-secondary');
  });

  it('says nothing of indexes on a day without them', () => {
    render(<PumpTable report={report([pump2, line({ meters: [] })])} selected={null} onSelect={vi.fn()} />);
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.queryByText(/Fuel pumps are read by index/)).toBeNull();
  });

  it('totals the station in two decimals on a day read by index, so the total agrees with its rows', () => {
    const day = { ...report([dual]), volumeDifference: { liters: -2.75, kwh: 0 } };
    const { unmount } = render(<PumpTable report={day} selected={null} onSelect={vi.fn()} />);
    const total = screen.getAllByRole('row').at(-1)!;
    for (const text of ['315.60 L', '300.00 L', '−2.75 L']) expect(total.textContent).toContain(text);
    unmount();
    // A day of meters keeps one decimal.
    render(<PumpTable report={report([pump2])} selected={null} onSelect={vi.fn()} />);
    expect(screen.getAllByRole('row').at(-1)!.textContent).toContain('−3.6 L');
  });

  it("shows a pump's shifts in two decimals, and each fuel under its shift when the report gives them", () => {
    const byShift: PumpShifts = {
      ...shifts,
      pumpId: 'p3',
      pumpNumber: 3,
      shifts: [
        {
          ...shifts.shifts[0],
          openingReading: null,
          closingReading: null,
          meteredQuantity: 508.65,
          recordedQuantity: 505.9,
          volumeDifference: -2.75,
          meters: [
            { product: 'GASOLINE', opening: 1735120, closing: 1735345.9, metered: 225.9, sold: 225.9, difference: 0, offShift: 0 },
            { product: 'DIESEL', opening: 1093566.29, closing: 1093849.04, metered: 282.75, sold: 280, difference: 2.75, offShift: 0 },
          ],
        },
        { ...shifts.shifts[1], openingReading: null, closingReading: null, meteredQuantity: 10.25, recordedQuantity: 10.25, volumeDifference: 0 },
      ],
    };
    render(<ShiftPanel line={dual} data={byShift} loading={false} error={null} onRetry={vi.fn()} />);
    const [, first, gasoline, diesel, second] = screen.getAllByRole('row');
    for (const text of ['508.65 L', '505.90 L', '−2.75 L']) expect(first.textContent).toContain(text);
    for (const text of ['Gasoline', '225.90 L', '0.00 L']) expect(gasoline.textContent).toContain(text);
    for (const text of ['Diesel', '282.75 L', '280.00 L', '−2.75 L']) expect(diesel.textContent).toContain(text);
    expect(within(diesel).getByText('−2.75 L').className).toContain('text-danger');
    // A shift the report gives no fuels for keeps its one line.
    for (const text of ['Aline Uwase', '10.25 L']) expect(second.textContent).toContain(text);
    expect(screen.getAllByRole('row')).toHaveLength(5);
  });

  it('words what moved, and signs a fuel gap as recorded less metered', () => {
    expect(movedText({ offShift: 0 })).toBeNull();
    expect(movedText({ offShift: -12.4 })).toBe('12.40 L moved between shifts');
    expect(meterVariance({ metered: 115.6, sold: 100, difference: 15.6 })).toBe(-15.6);
    expect(meterVariance({ metered: null, sold: 100, difference: null })).toBeNull();
  });
});

describe('ResolvePanel', () => {
  it('needs a note, then explains', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<ResolvePanel line={pump2} decisions={[]} shifts={shifts} canDecide onDecide={onDecide} />);
    await userEvent.click(screen.getByRole('button', { name: 'Mark as explained' }));
    expect(onDecide).not.toHaveBeenCalled();
    expect(screen.getByText(/Write what happened/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Note for the record'), 'Test pour into the calibration can');
    await userEvent.click(screen.getByRole('button', { name: 'Mark as explained' }));
    expect(onDecide).toHaveBeenCalledWith({ decision: 'explained', note: 'Test pour into the calibration can' });
  });

  it('flags the shift where the gap arose, naming its attendant in the shift picker', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<ResolvePanel line={pump2} decisions={[]} shifts={shifts} canDecide onDecide={onDecide} />);
    // The largest gap is chosen to start with; the button keeps the design's words.
    expect(screen.getByText(/Flag to Eric Niyonzima · 06:00 · −3.2 L/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Note for the record'), 'Please count calibration pours');
    await userEvent.click(screen.getByRole('button', { name: 'Flag to attendant' }));
    expect(onDecide).toHaveBeenCalledWith({ decision: 'flagged', note: 'Please count calibration pours', shift_id: 'm' });
  });

  it('puts its two decisions side by side', () => {
    render(<ResolvePanel line={pump2} decisions={[]} shifts={shifts} canDecide onDecide={vi.fn()} />);
    const explain = screen.getByRole('button', { name: 'Mark as explained' });
    const flag = screen.getByRole('button', { name: 'Flag to attendant' });
    expect(explain.parentElement).toBe(flag.parentElement);
    expect(explain.parentElement!.className).toContain('flex-wrap');
    expect(explain.parentElement!.className).not.toContain('flex-col');
  });

  it('shows the history and nothing to decide for a pump within tolerance', () => {
    render(
      <ResolvePanel
        line={line({})}
        decisions={[]}
        shifts={null}
        canDecide
        onDecide={vi.fn()}
      />,
    );
    expect(screen.getByText('Pump 1 is within tolerance. Nothing to resolve.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark as explained' })).toBeNull();
  });

  it('is read-only for people who do not decide', () => {
    render(<ResolvePanel line={pump2} decisions={[]} shifts={shifts} canDecide={false} onDecide={vi.fn()} />);
    expect(screen.queryByLabelText('Note for the record')).toBeNull();
  });
});

describe('PaymentTable', () => {
  it('marks prepaid payments as not in the till, and shows the discounts behind expected revenue', () => {
    render(
      <PaymentTable
        report={{
          ...report([]),
          expectedRevenue: 1358345,
          totalTransactions: 151,
          splitSales: 6,
          discounts: { total: 16928, card: 14428, promo: 2500, card_sales: 22, promo_sales: 4 },
          paymentBreakdown: [
            { method: 'CASH', count: 65, amount: 512840, prepaid: false },
            { method: 'MOMO', count: 51, amount: 401236, prepaid: false },
            { method: 'ACCOUNT', count: 22, amount: 255408, prepaid: true },
          ],
        }}
      />,
    );
    const balance = screen.getByRole('row', { name: /Prepaid balance/ });
    expect(within(balance).getByText('No · paid earlier')).toBeTruthy();
    expect(within(screen.getByRole('row', { name: /Recorded revenue/ })).getByText('1,169,484')).toBeTruthy();
    expect(screen.getByText(/6 were paid two ways/)).toBeTruthy();
    expect(screen.getByText('RWF 1,375,273')).toBeTruthy();
    expect(screen.getByText('−RWF 14,428')).toBeTruthy();
    // The design's words: the amount column and the first line of the working.
    expect(screen.getByRole('columnheader', { name: 'Amount' })).toBeTruthy();
    expect(screen.getByText('Metered volume × list price')).toBeTruthy();
  });

  it('lists cheque payments by name', () => {
    render(
      <PaymentTable
        report={{
          ...report([]),
          paymentBreakdown: [
            { method: 'CASH', count: 3, amount: 9000, prepaid: false },
            { method: 'CHEQUE', count: 2, amount: 250000, prepaid: false },
          ],
        }}
      />,
    );
    const cheque = screen.getByRole('row', { name: /Cheque/ });
    expect(within(cheque).getByText('250,000')).toBeTruthy();
    expect(screen.getByText('What was recorded against each way of paying')).toBeTruthy();
  });

  it('marks sales on account as not in the till: they are invoiced later', () => {
    render(
      <PaymentTable
        report={{
          ...report([]),
          paymentBreakdown: [
            { method: 'CASH', count: 3, amount: 9000, prepaid: false },
            { method: 'INVOICE', count: 4, amount: 412000, prepaid: false, onAccount: true },
          ],
        }}
      />,
    );
    const onAccount = screen.getByRole('row', { name: /On account/ });
    expect(within(onAccount).getByText('No · invoiced later')).toBeTruthy();
    expect(within(onAccount).getByText('412,000')).toBeTruthy();
    expect(screen.getByText('Sales on account are invoiced to the customer later; they are not cash in the till')).toBeTruthy();
  });

  it('says which rows are not in the till', () => {
    const cash = { method: 'CASH', count: 1, amount: 1000 };
    const balance = { method: 'ACCOUNT', count: 1, amount: 1000, prepaid: true };
    const account = { method: 'INVOICE', count: 1, amount: 1000, onAccount: true };
    expect(paymentMeta([cash], false)).toBe('What was recorded against each way of paying');
    expect(paymentMeta([cash, balance], false)).toMatch(/^Balance and voucher payments were paid for in advance/);
    expect(paymentMeta([cash], true)).toMatch(/^Balance and voucher payments were paid for in advance/);
    expect(paymentMeta([cash, balance, account], true)).toMatch(/sales on account are invoiced later; none of them is cash in the till$/);
  });

  it('keeps the plain table for a day without cards or vouchers', () => {
    render(<PaymentTable report={{ ...report([]), paymentBreakdown: [{ method: 'CASH', count: 3, amount: 9000 }] }} />);
    expect(screen.queryByText('In the till')).toBeNull();
    expect(screen.queryByText('Discounts')).toBeNull();
  });
});

describe('expectedNote', () => {
  it('names the discounts taken off expected revenue, as the design words it', () => {
    const discounts = { total: 16928, card: 14428, promo: 2500, card_sales: 22, promo_sales: 4 };
    expect(expectedNote({ expectedBasis: 'metered', discounts })).toBe('Metered × list price, less RWF 16,928 discounts');
    expect(expectedNote({ expectedBasis: 'metered' })).toBe('Metered volume × price in force');
    expect(expectedNote({ expectedBasis: 'metered', discounts: { ...discounts, total: 0 } })).toBe('Metered volume × price in force');
    expect(expectedNote({ expectedBasis: 'sales', discounts })).toBe('Recorded sales: meter readings incomplete');
  });
});

describe('a day read by tank', () => {
  const tankLine = line({
    expectedBasis: 'sales',
    openingReading: null,
    closingReading: null,
    meteredQuantity: null,
    volumeDifference: null,
    readingsComplete: false,
    measuredBy: 'tank',
  });
  const gasoline: ReportTank = {
    product: 'GASOLINE',
    unit: 'L',
    opening: 2000,
    closing: 9100,
    sold: 62,
    delivered: 8000,
    difference: -38,
    outcome: 'review',
    review_reason: 'Gasoline 38 L short',
    restocks: [
      { id: 'r1', reading_before: 1200, delivered_quantity: 8000, reading_after: 9162, received: 7962, note_difference: -38 },
    ],
  };
  const diesel: ReportTank = {
    product: 'DIESEL',
    unit: 'L',
    opening: 3000,
    closing: null,
    sold: 140,
    delivered: 0,
    difference: null,
    outcome: 'matched',
    review_reason: null,
    restocks: [],
  };

  it('shows each tank from opening to closing, its gap in words, and its restocks, with nothing to decide', () => {
    render(<TankTable tanks={[gasoline, diesel]} />);
    const [, g, restock, d] = screen.getAllByRole('row');
    for (const text of ['2,000.0', '8,000.0 L', '62.0 L', '9,100.0', 'Review', 'Gasoline 38 L short']) {
      expect(g.textContent).toContain(text);
    }
    expect(within(g).getByText('38.0 L short').className).toContain('text-danger');
    expect(restock.textContent).toBe(
      'Restock: 1,200.0 L before, 8,000.0 L on the delivery note, 9,162.0 L after. 7,962.0 L went in, 38.0 L short of the note.',
    );
    expect(d.textContent).toContain('Not read');
    expect(d.textContent).toContain('Unknown');
    expect(d.textContent).toContain('Matched');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('says a fuel pump was read per tank, where an old report shows a dash', () => {
    render(<PumpTable report={{ ...report([tankLine]), tank: [gasoline] }} selected={null} onSelect={vi.fn()} />);
    expect(screen.getAllByRole('row')[1].textContent).toContain('Read per tank');
  });

  it("says so in a tank-day pump's shifts too, and keeps an old day's 'No reading'", () => {
    const shifts: PumpShifts = {
      pumpId: 'p1',
      pumpNumber: 1,
      label: 'Pump 1',
      unit: 'L',
      date: '2026-12-10',
      shifts: [
        {
          shiftId: 'sh1',
          attendant: { id: 'a1', name: 'Aline Uwase' },
          startedAt: '2026-12-10T04:00:00Z',
          endedAt: '2026-12-10T12:00:00Z',
          shiftOpen: false,
          openingReading: null,
          closingReading: null,
          meteredQuantity: null,
          recordedQuantity: 62,
          sales: 3,
          recordedRevenue: 101246,
          volumeDifference: null,
          readingsComplete: false,
        },
      ],
    };
    const { unmount } = render(<ShiftPanel line={tankLine} data={shifts} loading={false} error={null} onRetry={vi.fn()} />);
    expect(screen.getAllByRole('row')[1].textContent).toContain('Read per tank');
    unmount();
    render(<ShiftPanel line={line({ meteredQuantity: null })} data={shifts} loading={false} error={null} onRetry={vi.fn()} />);
    expect(screen.getAllByRole('row')[1].textContent).toContain('No reading');
  });

  it('notes that expected revenue is recorded sales, the fuel being checked by tank', () => {
    expect(expectedNote({ expectedBasis: 'sales', tank: [gasoline] })).toBe('Recorded sales; fuel checked by tank');
    expect(expectedNote({ expectedBasis: 'sales', tank: [] })).toBe('Recorded sales: meter readings incomplete');
  });
});
