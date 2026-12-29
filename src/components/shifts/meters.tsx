'use client';

import { cx } from '@/lib/cx';
import { formatIndex, formatLitres, productName } from '@/lib/product-types';
import { ProductDot } from '@/components/stock/views';

/** One reading row of a shift (GET /shifts/:id/summary, meter_readings): a pump, and for a fuel pump read by index, one of its fuels. */
export interface ShiftMeterReading {
  pump_id: string;
  product_type: string;
  unit: string;
  opening_reading: number | string;
  closing_reading: number | string | null;
  /** The last closing index known when the shift opened; null when none was, absent on older responses. */
  expected_opening?: number | string | null;
  pump_number?: number | null;
  /** True for a fuel pump's index for one fuel; false or absent for one reading covering all a pump sells. */
  by_product?: boolean | null;
  pumps?: { pump_number?: number | null; product_types?: string[] | null } | null;
}

/** The same row measured against the shift's sales (the summary's pump_variance). */
export interface ShiftPumpVariance {
  pump_id: string;
  pump_number: number | null;
  product_type: string;
  unit: string;
  opening_reading: number;
  closing_reading: number | null;
  metered_quantity: number | null;
  /** That fuel's sales on that pump in the shift. */
  sold_quantity: number;
  variance: number | null;
  closing_status?: 'RECORDED' | 'MISSING' | 'MISSING_AUTO_CLOSED';
  expected_opening?: number | string | null;
}

/** The part of GET /shifts/:id/summary about pump readings; either name of each list is read. */
export interface ShiftMeterSummary {
  meter_readings?: ShiftMeterReading[];
  shift_meter_readings?: ShiftMeterReading[];
  pump_variance?: ShiftPumpVariance[];
  meter_variance?: { pumps?: ShiftPumpVariance[] } | null;
}

/** One fuel of one pump over a shift, as the block shows it. */
export interface ShiftIndexRow {
  key: string;
  /** "Pump 2 · Gasoline"; "Pump 2" for a dual pump read once for both fuels, as older apps did. */
  label: string;
  product: string;
  opening: number;
  closing: number | null;
  /** Set only when the shift opened at another index than the last one known. */
  expectedOpening: number | null;
  metered: number | null;
  sold: number;
  difference: number | null;
  closingStatus: 'RECORDED' | 'MISSING' | 'MISSING_AUTO_CLOSED';
}

const numberOrNull = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * A shift's fuel pumps by index, one row per pump and fuel, by pump number then
 * Gasoline, Diesel. Chargers are left out: their meter is read by the charger.
 * Empty for a shift with no pump readings (one read by tank).
 */
export function shiftIndexRows(summary: ShiftMeterSummary | null | undefined): ShiftIndexRow[] {
  if (!summary) return [];
  const readings = summary.meter_readings ?? summary.shift_meter_readings ?? [];
  const variance = summary.pump_variance ?? summary.meter_variance?.pumps ?? [];
  const isFuel = (r: { unit: string }) => String(r.unit).toUpperCase() !== 'KWH';
  const id = (r: { pump_id: string; product_type: string }) => `${r.pump_id}:${r.product_type}`;
  const readingOf = new Map(readings.filter(isFuel).map((r) => [id(r), r]));
  // The variance rows carry the sales; a summary with readings alone still shows its indexes.
  const source: Array<ShiftPumpVariance | ShiftMeterReading> = variance.length ? variance.filter(isFuel) : readings.filter(isFuel);
  const perPump = new Map<string, number>();
  for (const r of source) perPump.set(r.pump_id, (perPump.get(r.pump_id) ?? 0) + 1);

  return source
    .map((r) => {
      const reading = readingOf.get(id(r));
      const v = 'sold_quantity' in r ? r : null;
      const opening = numberOrNull(r.opening_reading) ?? 0;
      const closing = numberOrNull(r.closing_reading);
      const expected = numberOrNull(r.expected_opening ?? reading?.expected_opening);
      const number = r.pump_number ?? reading?.pump_number ?? reading?.pumps?.pump_number ?? null;
      const metered = v ? v.metered_quantity : closing === null ? null : closing - opening;
      // One row on a pump that sells two fuels is the older one reading for both: not one fuel's index.
      const bothFuels =
        reading?.by_product !== true && perPump.get(r.pump_id) === 1 && (reading?.pumps?.product_types?.length ?? 1) > 1;
      return {
        key: id(r),
        number,
        label: `Pump ${number ?? '?'}${bothFuels ? '' : ` · ${productName(r.product_type)}`}`,
        product: r.product_type,
        opening,
        closing,
        expectedOpening: expected !== null && Math.abs(expected - opening) >= 0.005 ? expected : null,
        metered,
        sold: v ? Number(v.sold_quantity) || 0 : 0,
        difference: v ? v.variance : null,
        closingStatus: v?.closing_status ?? (closing === null ? 'MISSING' : 'RECORDED'),
      };
    })
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || Number(a.product === 'DIESEL') - Number(b.product === 'DIESEL'))
    .map(({ number: _number, ...row }) => row);
}

/** "Opened at 4,512.40. The last shift closed at 4,500.00, so 12.40 L moved between shifts." */
export function openingNote(row: Pick<ShiftIndexRow, 'opening' | 'expectedOpening'>): string | null {
  if (row.expectedOpening === null) return null;
  return `Opened at ${formatIndex(row.opening)}. The last shift closed at ${formatIndex(row.expectedOpening)}, so ${formatLitres(
    Math.abs(row.opening - row.expectedOpening),
  )} moved between shifts.`;
}

/**
 * A shift's pumps by index: for each pump and fuel, the index it opened and
 * closed at, the litres between them, the litres sold in the app, and the gap.
 * Says so when the shift opened at another index than the last one closed at.
 */
export function ShiftIndexBlock({ rows, className }: { rows: ShiftIndexRow[]; className?: string }) {
  if (!rows.length) return null;
  return (
    <div className={cx('flex flex-col gap-3', className)}>
      {rows.map((r) => {
        // metered − sold: beyond half a litre through the pump without a sale is worth a look.
        const short = r.difference !== null && r.difference > 0.5;
        const note = openingNote(r);
        const closing =
          r.closing !== null ? formatIndex(r.closing) : r.closingStatus === 'MISSING_AUTO_CLOSED' ? 'Missing, closed automatically' : 'Not read yet';
        return (
          <section key={r.key} aria-label={r.label} className="flex flex-col gap-3 rounded-control border border-border p-4">
            <div className="flex items-center justify-between gap-3">
              <h4 className="m-0 flex items-center gap-2 text-14 font-semibold text-text">
                <ProductDot product={r.product} />
                {r.label}
              </h4>
              {r.difference !== null ? (
                <span className={cx('text-13 font-semibold whitespace-nowrap', short ? 'text-danger' : 'text-text-secondary')}>
                  {Math.abs(r.difference) < 0.005 ? 'No difference' : indexGap(r.difference)}
                </span>
              ) : null}
            </div>
            <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
              {(
                [
                  ['Opening index', formatIndex(r.opening)],
                  ['Closing index', closing],
                  ['Litres by index', r.metered === null ? 'Unknown' : formatLitres(r.metered)],
                  ['Litres sold', formatLitres(r.sold)],
                  ['Difference', r.difference === null ? 'Unknown' : Math.abs(r.difference) < 0.005 ? 'None' : indexGap(r.difference)],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex min-w-0 flex-col gap-0.5">
                  <dt className="font-mono text-10 font-medium tracking-p80 text-text-muted uppercase">{k}</dt>
                  <dd
                    className={cx(
                      'm-0 font-mono text-13 font-medium',
                      (k === 'Difference' && short) || (k === 'Closing index' && r.closing === null && r.closingStatus !== 'RECORDED' && r.closingStatus !== 'MISSING')
                        ? 'text-danger'
                        : 'text-text',
                    )}
                  >
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
            {note ? <p className="m-0 border-t border-border pt-2.5 text-13 text-text-secondary">{note}</p> : null}
          </section>
        );
      })}
      <p className="m-0 text-12 text-text-muted">
        The index is the pump&apos;s running total of litres for a fuel. Litres by index is the closing index less the
        opening one. Short means more went through the pump than was sold in the app.
      </p>
    </div>
  );
}

/** "3.20 L short" when sales explain more than the index moved by, "0.40 L over" the other way. */
function indexGap(difference: number): string {
  // metered − sold: positive means fuel went through the pump without a sale, which is the shortfall.
  return `${formatLitres(Math.abs(difference))} ${difference > 0 ? 'short' : 'over'}`;
}
