'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { cx } from '@/lib/cx';
import { formatMeter } from '@/lib/product-types';
import { ProductDot } from '@/components/stock/views';
import { gapText, noteGapText, stockName } from '@/components/stock/data';
import type { ShiftTank, ShiftTankRestock, ShiftTankSummary } from '@/types';
import type { ShiftMeterSummary } from './meters';

/** What the dashboard reads of GET /shifts/:id/summary: its tanks and its pump indexes. */
export type ShiftSummary = ShiftTankSummary & ShiftMeterSummary;

/** GET /shifts/:id/summary, the parts about tanks and pump indexes. */
export const getShiftTanks = (shiftId: string) =>
  api.get(`/shifts/${shiftId}/summary`).then((r) => r.data as ShiftSummary);

/**
 * Each shift's summary, by id: null when it could not be loaded; absent while
 * loading. One request per shift, shared by the tank and index blocks.
 */
export function useShiftSummaries(shiftIds: readonly string[]): Record<string, ShiftSummary | null> {
  const key = [...new Set(shiftIds)].sort().join('|');
  const [state, setState] = useState<{ key: string; rows: Record<string, ShiftSummary | null> }>({ key: '', rows: {} });
  useEffect(() => {
    if (!key) return;
    let live = true;
    const ids = key.split('|');
    const read = (id: string) => getShiftTanks(id).then((s) => s ?? null, () => null);
    void Promise.all(ids.map(read)).then((rows) => {
      if (live) setState({ key, rows: Object.fromEntries(ids.map((id, i) => [id, rows[i]])) });
    });
    return () => {
      live = false;
    };
  }, [key]);
  return state.key === key ? state.rows : {};
}

/** A summary's tank block: its fuels when the shift was read per fuel, else null. */
export const summaryTanks = (s: ShiftTankSummary | null | undefined): ShiftTank[] | null =>
  Array.isArray(s?.tank) && s.tank.length ? s.tank : null;

/**
 * The tank block of each shift, by id: its fuels when the shift was read per
 * fuel; null for a shift read pump by pump (from before tank readings) or whose
 * summary could not be loaded; absent while loading.
 */
export function useShiftTanks(shiftIds: readonly string[]): Record<string, ShiftTank[] | null> {
  const summaries = useShiftSummaries(shiftIds);
  return Object.fromEntries(Object.entries(summaries).map(([id, s]) => [id, summaryTanks(s)]));
}

const closingText = (t: ShiftTank) =>
  t.closing !== null
    ? formatMeter(t.closing, t.unit)
    : t.closing_status === 'MISSING_AUTO_CLOSED'
      ? 'Missing, closed automatically'
      : 'Missing';

/** One restock in a shift, in a sentence: before, the note, after, and what went in against the note. */
export function restockLine(r: ShiftTankRestock): string {
  const parts = [`${formatMeter(r.reading_before, 'L')} before`];
  if (r.delivered_quantity !== null) parts.push(`${formatMeter(r.delivered_quantity, 'L')} on the delivery note`);
  if (r.reading_after === null) return `Restock not finished: ${parts.join(', ')}.`;
  parts.push(`${formatMeter(r.reading_after, 'L')} after`);
  const received = r.received ?? r.reading_after - r.reading_before;
  const against = r.note_difference === null ? '' : `, ${noteGapText(r.note_difference, true)}`;
  return `Restock: ${parts.join(', ')}. ${formatMeter(received, 'L')} went in${against}.`;
}

/**
 * A shift's fuel tanks (the summary's "tank"): the level at opening and
 * closing, what was sold and delivered, the closing that sales explain, and
 * the gap. Short means fuel left the tank without a sale.
 */
export function ShiftTankBlock({
  tanks,
  products,
  className,
}: {
  tanks: ShiftTank[];
  /** Only these fuels, such as a pump's own. */
  products?: readonly string[];
  className?: string;
}) {
  const shown = products ? tanks.filter((t) => products.includes(t.product)) : tanks;
  if (!shown.length) return null;
  return (
    <div className={cx('flex flex-col gap-3', className)}>
      {shown.map((t) => {
        const name = stockName(t.product);
        const short = t.difference !== null && t.difference <= -0.05;
        return (
          <section
            key={t.product}
            aria-label={`${name} tank`}
            className="flex flex-col gap-3 rounded-control border border-border p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h4 className="m-0 flex items-center gap-2 text-14 font-semibold text-text">
                <ProductDot product={t.product} />
                {`${name} tank`}
              </h4>
              {t.difference !== null ? (
                <span className={cx('text-13 font-semibold whitespace-nowrap', short ? 'text-danger' : 'text-text-secondary')}>
                  {Math.abs(t.difference) < 0.05 ? 'No difference' : gapText(t.difference, t.unit)}
                </span>
              ) : null}
            </div>
            <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
              {(
                [
                  ['Opening', t.opening === null ? 'Not read' : formatMeter(t.opening, t.unit)],
                  ['Sold', formatMeter(t.sold, t.unit)],
                  ['Delivered', formatMeter(t.delivered, t.unit)],
                  ['Expected closing', t.expected_closing === null ? 'Unknown' : formatMeter(t.expected_closing, t.unit)],
                  ['Closing', closingText(t)],
                  ['Difference', t.difference === null ? 'Unknown' : gapText(t.difference, t.unit)],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex min-w-0 flex-col gap-0.5">
                  <dt className="font-mono text-10 font-medium tracking-p80 text-text-muted uppercase">{k}</dt>
                  <dd
                    className={cx(
                      'm-0 font-mono text-13 font-medium',
                      (k === 'Difference' && short) || (k === 'Closing' && t.closing === null) ? 'text-danger' : 'text-text',
                    )}
                  >
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
            {t.restocks.length ? (
              <ul className="m-0 flex list-none flex-col gap-1 border-t border-border p-0 pt-2.5">
                {t.restocks.map((r) => (
                  <li key={r.id} className="text-13 text-text-secondary">
                    {restockLine(r)}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
      <p className="m-0 text-12 text-text-muted">
        Expected closing is the opening reading, plus deliveries, less the station&apos;s sales of that fuel during the
        shift. Short means fuel left the tank without a sale.
      </p>
    </div>
  );
}
