'use client';

import { Fragment, useState, type FormEvent } from 'react';
import { Input, Select } from 'antd';
import { Check, CircleCheck, Flag } from 'lucide-react';
import { Button, Panel, StatusChip, type StatusTone } from '@/components/ui';
import { PanelError, PanelSkeleton, clock, num, rwf } from '@/components/overview/panels';
import { cx } from '@/lib/cx';
import { ProductTags } from '@/components/pumps/ProductTags';
import { formatIndex, formatLitres, formatMeter, pointLabel, productName, pumpProducts } from '@/lib/product-types';
import { gapText } from '@/components/stock/data';
import { ProductDot } from '@/components/stock/views';
import { restockLine } from '@/components/shifts/tank';
import type { Decision, PumpLine, PumpLineMeter, PumpShifts, Report, ReportTank } from './types';

const signed = (n: number, unit?: string) => {
  const body = unit ? formatMeter(Math.abs(n), unit) : num(Math.abs(n));
  return n === 0 ? body : `${n < 0 ? '−' : '+'}${body}`;
};
const meter = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** A gap in litres worked out from an index, signed: "−3.20 L", "+0.40 L", "0.00 L". */
const signedLitres = (n: number) => (Math.abs(n) < 0.005 ? formatLitres(0) : `${n < 0 ? '−' : '+'}${formatLitres(Math.abs(n))}`);

/** True on a day a fuel pump was read by index: litres then read to two decimals, as the index does. */
export const readByIndex = (report: Pick<Report, 'pumpBreakdown'>): boolean => report.pumpBreakdown.some((l) => lineMeters(l).length > 0);
/** "512.40 L" where the litres come from an index, "512.4 L" or "48.0 kWh" otherwise. */
const quantityText = (n: number, unit: string, exact: boolean) => (exact && unit !== 'KWH' ? formatLitres(n) : formatMeter(n, unit));
/** The same, signed as a gap. */
const signedQuantity = (n: number, unit: string, exact: boolean) => (exact && unit !== 'KWH' ? signedLitres(n) : signed(n, unit));
/** Beyond this many litres a fuel's gap, or what moved between shifts, puts its pump in review. */
const INDEX_TOLERANCE_L = 0.5;

/** The fuels of a pump line read by index that day; empty for a charger, a tank day or an older report. */
export const lineMeters = (l: Pick<PumpLine, 'meters'>): PumpLineMeter[] => (Array.isArray(l.meters) ? l.meters : []);

/**
 * A fuel's gap signed as the Variance column is, recorded less metered, so
 * negative means fuel went through the pump without a sale. The report gives
 * it the other way round (metered − sold). Null while a closing index is missing.
 */
export function meterVariance(m: Pick<PumpLineMeter, 'metered' | 'sold' | 'difference'>): number | null {
  if (m.metered !== null && m.metered !== undefined) return Math.round((Number(m.sold) - Number(m.metered)) * 100) / 100;
  return m.difference === null || m.difference === undefined ? null : -m.difference;
}

/**
 * "12.40 L moved between shifts": a shift opened at another index than the last
 * one closed at, so that fuel went through the pump with no shift open. Null
 * when nothing moved.
 */
export function movedText(m: Pick<PumpLineMeter, 'offShift'>): string | null {
  const moved = Math.abs(Number(m.offShift) || 0);
  return moved < 0.005 ? null : `${formatLitres(moved)} moved between shifts`;
}

const when = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kigali',
  }).format(new Date(iso));

const OUTCOME: Record<PumpLine['outcome'], { label: string; tone: StatusTone }> = {
  review: { label: 'Review', tone: 'danger' },
  matched: { label: 'Matched', tone: 'success' },
  offline: { label: 'Offline', tone: 'neutral' },
};

/** The tables' head and body cells, edge to edge in their panel; shared with the charging tables. */
export const head =
  'px-3 py-2.5 text-left type-overline text-11 font-medium whitespace-nowrap text-text-muted first:pl-5 last:pr-5';
export const right = 'text-right';
export const cellBase = 'border-t border-border px-3 py-3 first:pl-5 last:pr-5';
/** The shift table sits inside the panel's padding, so its edge cells have none. */
const shiftHead = 'px-3 py-2.5 text-left type-overline text-11 font-medium whitespace-nowrap text-text-muted first:pl-0 last:pr-0';
const shiftCell = 'border-t border-border px-3 py-3 first:pl-0 last:pr-0';

/** The Expected revenue tile's line: how the figure was reached, with the discounts taken off it. */
export function expectedNote(report: Pick<Report, 'expectedBasis' | 'discounts' | 'tank'>): string {
  const off = report.discounts?.total ?? 0;
  // A day read by tank values recorded sales; the tanks check the fuel.
  if (report.tank?.length && report.expectedBasis === 'sales') return 'Recorded sales; fuel checked by tank';
  if (report.expectedBasis === 'metered') {
    return off > 0 ? `Metered × list price, less ${rwf(off)} discounts` : 'Metered volume × price in force';
  }
  return report.expectedBasis === 'mixed' ? 'Metered where readings are complete' : 'Recorded sales: meter readings incomplete';
}

/* ---------------------------------------------------------------- By pump */

export function PumpTable({
  report,
  selected,
  onSelect,
}: {
  report: Report;
  selected: string | null;
  onSelect: (pumpId: string) => void;
}) {
  const lines = report.pumpBreakdown;
  // The station's litres in two decimals on a day read by index, so the total agrees with its rows.
  const exact = readByIndex(report);
  const liters = lines.filter((l) => l.unit === 'L');
  const kwh = lines.filter((l) => l.unit === 'KWH');
  const sum = (ls: PumpLine[], f: (l: PumpLine) => number | null) => ls.reduce((s, l) => s + (f(l) ?? 0), 0);
  // One line per unit, so the total row does not widen its columns.
  const both = (f: (l: PumpLine) => number | null) => (
    <span className="flex flex-col items-end gap-0.5">
      {liters.length ? <span>{quantityText(sum(liters, f), 'L', exact)}</span> : null}
      {kwh.length ? <span>{formatMeter(sum(kwh, f), 'KWH')}</span> : null}
    </span>
  );
  const reviewNote = (l: PumpLine) =>
    l.reviewReason === 'readings_missing'
      ? 'A closing reading is missing'
      : l.reviewReason === 'off_shift'
        ? 'A fuel’s index moved between two shifts, with nobody on the pump'
        : null;

  return (
    <Panel title="By pump" meta="Discrepancies first · readings from the shift open and close" padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-240 border-collapse">
          <thead className="bg-surface-muted">
            <tr>
              <th scope="col" className={head}>
                Pump
              </th>
              {['Opening', 'Closing', 'Metered', 'Recorded', 'Variance', 'Expected RWF', 'Difference RWF'].map((h) => (
                <th key={h} scope="col" className={cx(head, right)}>
                  {h}
                </th>
              ))}
              <th scope="col" className={head}>
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const review = l.outcome === 'review';
              const isSelected = selected === l.pumpId;
              const cell = cx(cellBase, review && 'bg-danger-tint');
              const tone = review && l.reviewReason === 'variance' ? 'text-danger' : 'text-text';
              // A pump read by index: one fuel reads on the pump's own row, two each get a row under it.
              const fuels = lineMeters(l);
              const only = fuels.length === 1 ? fuels[0] : null;
              const onlyMoved = only ? movedText(only) : null;
              return (
                <Fragment key={l.pumpId}>
                  <tr onClick={() => onSelect(l.pumpId)} className="cursor-pointer">
                    <th
                      scope="row"
                      className={cx(cell, 'text-left', isSelected && 'shadow-[inset_3px_0_0_var(--primary)]')}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(l.pumpId);
                        }}
                        aria-pressed={isSelected}
                        className="flex cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left"
                      >
                        <span className="text-14 font-semibold whitespace-nowrap text-text">
                          {pointLabel(l.pumpNumber, l.productType, l)}
                        </span>
                        <ProductTags types={pumpProducts(l)} />
                      </button>
                      {onlyMoved ? (
                        <span
                          className={cx(
                            'mt-1 block text-12 font-normal whitespace-nowrap',
                            Math.abs(only!.offShift) > INDEX_TOLERANCE_L ? 'text-danger' : 'text-text-secondary',
                          )}
                        >
                          {onlyMoved}
                        </span>
                      ) : null}
                    </th>
                    <td className={cx(cell, right, 'font-mono text-13 text-text-secondary')}>
                      {only ? (only.opening === null ? '—' : formatIndex(only.opening)) : fuels.length ? '' : meter(l.openingReading)}
                    </td>
                    <td className={cx(cell, right, 'font-mono text-13 text-text-secondary')}>
                      {only ? (only.closing === null ? '—' : formatIndex(only.closing)) : fuels.length ? '' : meter(l.closingReading)}
                    </td>
                    <td className={cx(cell, right, 'font-mono text-13 whitespace-nowrap text-text')}>
                      {l.meteredQuantity === null
                        ? l.measuredBy === 'tank'
                          ? 'Read per tank'
                          : '—'
                        : fuels.length
                          ? formatLitres(l.meteredQuantity)
                          : formatMeter(l.meteredQuantity, l.unit)}
                    </td>
                    <td className={cx(cell, right, 'font-mono text-13 whitespace-nowrap text-text')}>
                      {fuels.length ? formatLitres(l.quantity) : formatMeter(l.quantity, l.unit)}
                    </td>
                    <td className={cx(cell, right, 'font-mono text-13 font-semibold whitespace-nowrap', tone)}>
                      {l.volumeDifference === null
                        ? '—'
                        : fuels.length
                          ? signedLitres(l.volumeDifference)
                          : signed(l.volumeDifference, l.unit)}
                    </td>
                    <td className={cx(cell, right, 'font-mono text-13 text-text')}>{num(l.expectedRevenue)}</td>
                    <td className={cx(cell, right, 'font-mono text-13 font-semibold', tone)}>{signed(l.difference)}</td>
                    <td className={cell} title={reviewNote(l) ?? undefined}>
                      <span className="flex flex-col items-start gap-1">
                        <StatusChip tone={OUTCOME[l.outcome].tone}>{OUTCOME[l.outcome].label}</StatusChip>
                        {review && l.reviewReason === 'off_shift' ? (
                          <span className="text-12 whitespace-nowrap text-danger">Index moved between shifts</span>
                        ) : null}
                        {l.resolution ? (
                          <span className="text-12 whitespace-nowrap text-text-secondary">
                            {l.resolution.decision === 'explained' ? 'Explained' : 'Flagged'}
                          </span>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                  {fuels.length > 1
                    ? fuels.map((m) => {
                        const moved = movedText(m);
                        const gap = meterVariance(m);
                        const gapOff = gap !== null && Math.abs(gap) > INDEX_TOLERANCE_L;
                        const movedOff = Math.abs(m.offShift) > INDEX_TOLERANCE_L;
                        // Under its pump's row with no line between, so the pump and its fuels read as one.
                        const sub = cx('px-3 pt-0 pb-3 first:pl-5 last:pr-5', review && 'bg-danger-tint');
                        return (
                          <tr key={`${l.pumpId}:${m.product}`} onClick={() => onSelect(l.pumpId)} className="cursor-pointer">
                            <th scope="row" className={cx(sub, 'text-left font-normal')}>
                              <span className="flex items-center gap-2 pl-4 text-13 whitespace-nowrap text-text-secondary">
                                <ProductDot product={m.product} />
                                {productName(m.product)}
                                <span className="sr-only">{` on ${pointLabel(l.pumpNumber, l.productType, l)}`}</span>
                              </span>
                            </th>
                            <td className={cx(sub, right, 'font-mono text-13 text-text-secondary')}>
                              {m.opening === null ? '—' : formatIndex(m.opening)}
                            </td>
                            <td className={cx(sub, right, 'font-mono text-13 text-text-secondary')}>
                              {m.closing === null ? '—' : formatIndex(m.closing)}
                            </td>
                            <td className={cx(sub, right, 'font-mono text-13 whitespace-nowrap text-text-secondary')}>
                              {m.metered === null ? '—' : formatLitres(m.metered)}
                            </td>
                            <td className={cx(sub, right, 'font-mono text-13 whitespace-nowrap text-text-secondary')}>
                              {formatLitres(m.sold)}
                            </td>
                            <td
                              className={cx(
                                sub,
                                right,
                                'font-mono text-13 whitespace-nowrap',
                                gapOff ? 'font-semibold text-danger' : 'text-text-secondary',
                              )}
                            >
                              {gap === null ? '—' : signedLitres(gap)}
                            </td>
                            <td
                              colSpan={3}
                              className={cx(sub, 'text-12 whitespace-nowrap', movedOff ? 'text-danger' : 'text-text-secondary')}
                            >
                              {moved}
                            </td>
                          </tr>
                        );
                      })
                    : null}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-surface-muted">
              <th
                scope="row"
                className={cx(cellBase, 'border-border-strong text-left text-14 font-semibold text-text')}
              >
                Station total
              </th>
              <td className={cx(cellBase, 'border-border-strong')} />
              <td className={cx(cellBase, 'border-border-strong')} />
              <td
                className={cx(
                  cellBase,
                  'border-border-strong',
                  right,
                  'font-mono text-13 font-semibold whitespace-nowrap text-text',
                )}
              >
                {both((l) => l.meteredQuantity)}
              </td>
              <td
                className={cx(
                  cellBase,
                  'border-border-strong',
                  right,
                  'font-mono text-13 font-semibold whitespace-nowrap text-text',
                )}
              >
                {both((l) => l.quantity)}
              </td>
              <td
                className={cx(
                  cellBase,
                  'border-border-strong',
                  right,
                  'font-mono text-13 font-semibold whitespace-nowrap',
                  Math.abs(report.volumeDifference.liters) > report.tolerance ? 'text-danger' : 'text-text',
                )}
              >
                {[
                  liters.length ? signedQuantity(report.volumeDifference.liters, 'L', exact) : null,
                  kwh.length && report.volumeDifference.kwh ? signed(report.volumeDifference.kwh, 'KWH') : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </td>
              <td className={cx(cellBase, 'border-border-strong', right, 'font-mono text-13 font-semibold text-text')}>
                {num(report.expectedRevenue)}
              </td>
              <td
                className={cx(
                  cellBase,
                  'border-border-strong',
                  right,
                  'font-mono text-13 font-semibold',
                  report.difference < 0 ? 'text-danger' : 'text-text',
                )}
              >
                {signed(report.difference)}
              </td>
              <td className={cx(cellBase, 'border-border-strong')} />
            </tr>
          </tfoot>
        </table>
      </div>
      {lines.some((l) => lineMeters(l).length) ? (
        <p className="m-0 border-t border-border px-5 py-3 text-13 text-text-secondary">
          Fuel pumps are read by index, the pump&apos;s running total of litres for each fuel. Opening and Closing are
          the index when the day&apos;s first shift started and its last one ended, Metered is the litres between
          them, and Recorded is the litres sold in the app. Litres moved between shifts went through the pump with no
          shift open: a shift started at a different index from where the last one ended.
        </p>
      ) : null}
    </Panel>
  );
}

/* ---------------------------------------------------------------- By tank */

const TANK_OUTCOME: Record<ReportTank['outcome'], { label: string; tone: StatusTone }> = {
  review: { label: 'Review', tone: 'danger' },
  matched: { label: 'Matched', tone: 'success' },
};

/**
 * On a day the station read its fuel by tank: each fuel's tank from the
 * day's first reading to its last, with the deliveries and sales between, and
 * the gap the readings show. For review only; decisions are made per pump.
 */
export function TankTable({ tanks }: { tanks: ReportTank[] }) {
  return (
    <Panel title="By tank" meta="One tank per fuel · readings, deliveries and sales over the day" padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-200 border-collapse">
          <thead className="bg-surface-muted">
            <tr>
              <th scope="col" className={head}>
                Fuel
              </th>
              {['Opening', 'Delivered', 'Sold', 'Closing', 'Difference'].map((h) => (
                <th key={h} scope="col" className={cx(head, right)}>
                  {h}
                </th>
              ))}
              <th scope="col" className={head}>
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {tanks.map((t) => {
              const review = t.outcome === 'review';
              const cell = cx(cellBase, review && 'bg-danger-tint');
              const o = TANK_OUTCOME[t.outcome] ?? TANK_OUTCOME.matched;
              const name = productName(t.product);
              const short = t.difference !== null && t.difference <= -0.05;
              return (
                <Fragment key={t.product}>
                  <tr>
                    <th scope="row" className={cx(cell, 'text-left')}>
                      <span className="flex items-center gap-2.5 text-14 font-semibold whitespace-nowrap text-text">
                        <ProductDot product={t.product} />
                        {name}
                      </span>
                    </th>
                    <td className={cx(cell, right, 'font-mono text-13 text-text-secondary')}>{meter(t.opening)}</td>
                    <td className={cx(cell, right, 'font-mono text-13 whitespace-nowrap text-text')}>
                      {formatMeter(t.delivered, t.unit)}
                    </td>
                    <td className={cx(cell, right, 'font-mono text-13 whitespace-nowrap text-text')}>
                      {formatMeter(t.sold, t.unit)}
                    </td>
                    <td className={cx(cell, right, 'font-mono text-13 text-text-secondary')}>
                      {t.closing === null ? 'Not read' : meter(t.closing)}
                    </td>
                    <td
                      className={cx(
                        cell,
                        right,
                        'font-mono text-13 font-semibold whitespace-nowrap',
                        short && review ? 'text-danger' : 'text-text',
                      )}
                    >
                      {t.difference === null ? 'Unknown' : gapText(t.difference, t.unit)}
                    </td>
                    <td className={cell}>
                      <span className="flex flex-col items-start gap-1">
                        <StatusChip tone={o.tone}>{o.label}</StatusChip>
                        {review && t.review_reason ? (
                          <span className="text-12 whitespace-nowrap text-text-secondary">{t.review_reason}</span>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                  {t.restocks.length ? (
                    <tr>
                      <td colSpan={7} className="px-5 pb-3 text-13 text-text-secondary">
                        <ul className="m-0 flex list-none flex-col gap-1 p-0">
                          {t.restocks.map((r) => (
                            <li key={r.id}>{restockLine(r)}</li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="m-0 border-t border-border px-5 py-3 text-12 text-text-muted">
        Pumps of one fuel share its tank, so fuel is checked here rather than pump by pump. Short means fuel left the
        tank without a sale. A restock&apos;s own jump is shown on its line, not in the difference.
      </p>
    </Panel>
  );
}

/* ---------------------------------------------------------------- By attendant / by payment */

export function AttendantTable({ report }: { report: Report }) {
  const rows = report.attendantBreakdown;
  const exact = readByIndex(report);
  return (
    <Panel title="By attendant" meta="Sales recorded by each attendant that day" padded={false}>
      {rows.length === 0 ? (
        <p className="m-0 px-5 py-8 text-center text-14 text-text-secondary">No sales were recorded that day.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-160 border-collapse">
            <thead className="bg-surface-muted">
              <tr>
                <th scope="col" className={head}>
                  Attendant
                </th>
                {['Sales', 'Fuel', 'Energy', 'Revenue RWF'].map((h) => (
                  <th key={h} scope="col" className={cx(head, right)}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.attendantId}>
                  <th scope="row" className={cx(cellBase, 'text-left text-14 font-semibold text-text')}>
                    {a.attendantName}
                  </th>
                  <td className={cx(cellBase, right, 'font-mono text-13 text-text')}>{num(a.transactionCount)}</td>
                  <td className={cx(cellBase, right, 'font-mono text-13 text-text')}>{quantityText(a.liters, 'L', exact)}</td>
                  <td className={cx(cellBase, right, 'font-mono text-13 text-text')}>{formatMeter(a.kwh, 'KWH')}</td>
                  <td className={cx(cellBase, right, 'font-mono text-13 font-semibold text-text')}>{num(a.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

const PAY: Record<string, string> = {
  CASH: 'Cash',
  MOMO: 'MoMo',
  CARD: 'Bank card',
  CHEQUE: 'Cheque',
  ACCOUNT: 'Prepaid balance',
  VOUCHER: 'Prepaid voucher',
  INVOICE: 'On account',
};
const PAY_DOT: Record<string, string> = {
  CASH: 'bg-pay-cash',
  MOMO: 'bg-pay-momo',
  CARD: 'bg-pay-card',
  CHEQUE: 'bg-chart-4',
  ACCOUNT: 'bg-pay-account',
  VOUCHER: 'bg-pay-voucher',
  INVOICE: 'bg-chart-6',
};
const TILL: Record<string, string> = {
  CASH: 'Yes',
  MOMO: 'MoMo wallet',
  CARD: 'Card terminal',
  CHEQUE: 'Cheque to bank',
  ACCOUNT: 'No · paid earlier',
  VOUCHER: 'No · paid earlier',
  INVOICE: 'No · invoiced later',
};

/** The payment table's line under its title: which rows are not cash in the till, and why. */
export function paymentMeta(rows: Report['paymentBreakdown'], discounts: boolean): string {
  const prepaid = rows.some((p) => p.prepaid);
  const onAccount = rows.some((p) => p.onAccount || p.method === 'INVOICE');
  if (prepaid && onAccount) return 'Balance and voucher payments were paid in advance, and sales on account are invoiced later; none of them is cash in the till';
  if (onAccount) return 'Sales on account are invoiced to the customer later; they are not cash in the till';
  if (prepaid || discounts) return 'Balance and voucher payments were paid for in advance; they are not cash in the till';
  return 'What was recorded against each way of paying';
}

/**
 * The day by payment (Pencil "Web / Reconciliation · By payment"). Balance and
 * voucher payments were paid for before the sale, and sales on account are
 * invoiced after it, so neither is in the till; discounts are shown beside,
 * with how expected revenue allows for them.
 */
export function PaymentTable({ report }: { report: Report }) {
  const total = report.paymentBreakdown.reduce((s, p) => s + p.amount, 0);
  const payments = report.paymentBreakdown.reduce((s, p) => s + p.count, 0);
  const d = report.discounts;
  const hasNew =
    report.paymentBreakdown.some((p) => p.prepaid || p.onAccount || p.method === 'INVOICE') || (d?.total ?? 0) > 0;
  const table = (
    <Panel title="By payment" meta={paymentMeta(report.paymentBreakdown, (d?.total ?? 0) > 0)} padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-150 border-collapse">
          <thead className="bg-surface-muted">
            <tr>
              <th scope="col" className={head}>
                Payment
              </th>
              {['Payments', 'Amount', 'Share', ...(hasNew ? ['In the till'] : [])].map((h) => (
                <th key={h} scope="col" className={cx(head, right)}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.paymentBreakdown.map((p) => (
              <tr key={p.method}>
                <th scope="row" className={cx(cellBase, 'text-left text-14 font-semibold text-text')}>
                  <span className="flex items-center gap-2.5">
                    <span aria-hidden className={cx('size-2 rounded-full', PAY_DOT[p.method] ?? 'bg-text-muted')} />
                    {PAY[p.method] ?? p.method}
                  </span>
                </th>
                <td className={cx(cellBase, right, 'font-mono text-13 text-text')}>{num(p.count)}</td>
                <td className={cx(cellBase, right, 'font-mono text-13 font-semibold text-text')}>{num(p.amount)}</td>
                <td className={cx(cellBase, right, 'font-mono text-13 text-text-muted')}>
                  {total ? ((p.amount / total) * 100).toFixed(1) : '0.0'}%
                </td>
                {hasNew ? <td className={cx(cellBase, right, 'text-13 text-text-secondary')}>{TILL[p.method] ?? '—'}</td> : null}
              </tr>
            ))}
            <tr className="bg-surface-muted">
              <th scope="row" className={cx(cellBase, 'text-left text-14 font-semibold text-text')}>
                Recorded revenue
              </th>
              <td className={cx(cellBase, right, 'font-mono text-13 text-text')}>{num(payments)}</td>
              <td className={cx(cellBase, right, 'font-mono text-13 font-semibold text-text')}>{num(total)}</td>
              <td className={cx(cellBase, right, 'font-mono text-13 text-text-muted')}>100%</td>
              {hasNew ? <td className={cellBase} /> : null}
            </tr>
          </tbody>
        </table>
      </div>
      {report.splitSales ? (
        <p className="m-0 border-t border-border px-5 py-3 text-13 text-text-secondary">
          {num(report.totalTransactions)} sales. {num(report.splitSales)} {report.splitSales === 1 ? 'was' : 'were'} paid two ways, a balance or voucher plus
          cash, card or MoMo; each part is counted in its own row.
        </p>
      ) : null}
    </Panel>
  );
  if (!hasNew || !d) return table;
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      {table}
      <div className="flex flex-col gap-4">
        <Panel title="Discounts" meta="Already taken off the price of each sale">
          <dl className="m-0 flex flex-col">
            {[
              [`Card discounts · ${num(d.card_sales)} ${d.card_sales === 1 ? 'sale' : 'sales'}`, d.card],
              [`Promo vouchers · ${num(d.promo_sales)} ${d.promo_sales === 1 ? 'sale' : 'sales'}`, d.promo],
              ['Total discounts', d.total],
            ].map(([k, v], i) => (
              <div key={String(k)} className={cx('flex items-center justify-between gap-3 py-2.5', i > 0 && 'border-t border-border')}>
                <dt className="text-14 text-text-secondary">{k}</dt>
                <dd className="m-0 font-mono text-13 font-medium text-text">−{rwf(Number(v))}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="How expected revenue is worked out">
          <dl className="m-0 flex flex-col">
            {[
              ['Metered volume × list price', rwf(report.expectedRevenue + d.total)],
              ['Less discounts recorded', `−${rwf(d.total)}`],
              ['Expected revenue', rwf(report.expectedRevenue)],
            ].map(([k, v], i) => (
              <div key={k} className={cx('flex items-center justify-between gap-3 py-2.5', i > 0 && 'border-t border-border')}>
                <dt className="text-14 text-text-secondary">{k}</dt>
                <dd className="m-0 font-mono text-13 font-medium text-text">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- One pump by shift */

export function ShiftPanel({
  line,
  data,
  loading,
  error,
  onRetry,
}: {
  line: PumpLine;
  data: PumpShifts | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const label = pointLabel(line.pumpNumber, line.productType, line);
  const gap = line.volumeDifference;
  // A pump read by index: litres in two decimals, as on its row in the table above.
  const exact = lineMeters(line).length > 0;
  const meta =
    line.reviewReason === 'variance' && gap !== null && gap < 0
      ? `Where the ${quantityText(Math.abs(gap), line.unit, exact)} went missing`
      : line.reviewReason === 'off_shift'
        ? 'The index moved between shifts, with nobody on the pump'
        : 'Metered against recorded, shift by shift';
  return (
    <Panel title={`${label} by shift`} meta={meta} padded={false}>
      {error && !data ? (
        <div className="p-5">
          <PanelError message="The shifts could not be loaded." onRetry={onRetry} />
        </div>
      ) : loading && !data ? (
        <div className="p-5">
          <PanelSkeleton rows={3} />
        </div>
      ) : !data || data.shifts.length === 0 ? (
        <p className="m-0 px-5 py-8 text-center text-14 text-text-secondary">No shift used {label} that day.</p>
      ) : (
        // Inset in the panel with a plain head, as the design draws this one.
        <div className="overflow-x-auto px-5 pt-2 pb-1">
          <table className="w-full min-w-130 border-collapse">
            <thead>
              <tr>
                <th scope="col" className={shiftHead}>
                  Shift
                </th>
                {['Metered', 'Recorded', 'Variance'].map((h) => (
                  <th key={h} scope="col" className={cx(shiftHead, right)}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.shifts.map((s) => {
                const off = s.volumeDifference !== null && Math.abs(s.volumeDifference) > 0.5;
                const row = (
                  <tr key={s.shiftId ?? 'none'}>
                    <th scope="row" className={cx(shiftCell, 'text-left')}>
                      <span className="flex items-center gap-3">
                        <span
                          aria-hidden
                          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-12 font-semibold text-text-secondary"
                        >
                          {(s.attendant?.name ?? '?')
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((w) => w[0])
                            .join('')
                            .toUpperCase()}
                        </span>
                        <span className="flex flex-col gap-0.5">
                          <span className="text-14 font-semibold text-text">
                            {s.attendant?.name ?? 'No shift recorded'}
                          </span>
                          <span className="font-mono text-12 font-normal text-text-muted">
                            {s.startedAt ? clock(s.startedAt) : '—'} to{' '}
                            {s.shiftOpen ? 'now' : s.endedAt ? clock(s.endedAt) : '—'}
                          </span>
                        </span>
                      </span>
                    </th>
                    <td className={cx(shiftCell, right, 'font-mono text-13 text-text')}>
                      {s.meteredQuantity === null
                        ? line.measuredBy === 'tank'
                          ? 'Read per tank'
                          : 'No reading'
                        : quantityText(s.meteredQuantity, data.unit, exact)}
                    </td>
                    <td className={cx(shiftCell, right, 'font-mono text-13 text-text')}>
                      {quantityText(s.recordedQuantity, data.unit, exact)}
                    </td>
                    <td
                      className={cx(
                        shiftCell,
                        right,
                        'font-mono text-13 font-semibold',
                        off ? 'text-danger' : s.volumeDifference === null ? 'text-text' : 'text-success',
                      )}
                    >
                      {s.volumeDifference === null ? '—' : signedQuantity(s.volumeDifference, data.unit, exact)}
                    </td>
                  </tr>
                );
                // Each fuel's own index on the shift, when the report gives it: one fuel short and the other over do not cancel out.
                const fuels = lineMeters(s);
                if (fuels.length < 2) return row;
                return (
                  <Fragment key={s.shiftId ?? 'none'}>
                    {row}
                    {fuels.map((m) => {
                      const fuelGap = meterVariance(m);
                      const moved = movedText(m);
                      const fuelOff = fuelGap !== null && Math.abs(fuelGap) > INDEX_TOLERANCE_L;
                      const sub = 'px-3 pt-0 pb-2.5 first:pl-0 last:pr-0 font-mono text-13 whitespace-nowrap';
                      return (
                        <tr key={`${s.shiftId ?? 'none'}:${m.product}`}>
                          <th scope="row" className={cx(sub, 'text-left font-sans font-normal text-text-secondary')}>
                            <span className="flex items-center gap-2 pl-11">
                              <ProductDot product={m.product} />
                              {productName(m.product)}
                              {moved ? <span className="text-12 text-text-muted">{` · ${moved}`}</span> : null}
                            </span>
                          </th>
                          <td className={cx(sub, right, 'text-text-secondary')}>{m.metered === null ? 'No reading' : formatLitres(m.metered)}</td>
                          <td className={cx(sub, right, 'text-text-secondary')}>{formatLitres(m.sold)}</td>
                          <td className={cx(sub, right, fuelOff ? 'font-semibold text-danger' : 'text-text-secondary')}>
                            {fuelGap === null ? '—' : signedLitres(fuelGap)}
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/* ---------------------------------------------------------------- Resolve */

export function ResolvePanel({
  line,
  decisions,
  shifts,
  canDecide,
  onDecide,
}: {
  line: PumpLine;
  decisions: Decision[];
  shifts: PumpShifts | null;
  canDecide: boolean;
  onDecide: (body: { decision: 'explained' | 'flagged'; note: string; shift_id?: string }) => Promise<void>;
}) {
  const label = pointLabel(line.pumpNumber, line.productType, line);
  const history = decisions.filter((d) => d.pumpId === line.pumpId);
  // Whose shift to flag: the one with the largest gap, unless someone picks another.
  const flaggable = (shifts?.shifts ?? []).filter((s) => s.shiftId && s.attendant);
  const worst = [...flaggable].sort((a, b) => Math.abs(b.volumeDifference ?? 0) - Math.abs(a.volumeDifference ?? 0))[0];
  const [shiftId, setShiftId] = useState<string | undefined>(undefined);
  const chosen = flaggable.find((s) => s.shiftId === shiftId) ?? worst;
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState<'explained' | 'flagged' | null>(null);

  const submit = async (decision: 'explained' | 'flagged', e?: FormEvent) => {
    e?.preventDefault();
    if (note.trim().length < 3) {
      setProblem('Write what happened, so the decision makes sense to whoever reads it later.');
      return;
    }
    if (decision === 'flagged' && !chosen?.shiftId) {
      setProblem('There is no shift on this pump to flag.');
      return;
    }
    setProblem('');
    setBusy(decision);
    try {
      await onDecide({
        decision,
        note: note.trim(),
        ...(decision === 'flagged' ? { shift_id: chosen!.shiftId! } : {}),
      });
      setNote('');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'The decision could not be saved.');
    } finally {
      setBusy(null);
    }
  };

  const needsDecision = line.outcome === 'review';
  return (
    <Panel
      title={needsDecision ? 'Resolve this discrepancy' : `${label} decisions`}
      meta="Decisions are kept in the audit log"
    >
      <div className="flex flex-col gap-4">
        {!needsDecision && history.length === 0 ? (
          <p className="m-0 flex items-center gap-2 text-14 text-text-secondary">
            <CircleCheck size={16} aria-hidden className="text-success" />
            {line.outcome === 'offline'
              ? `${label} was out of service.`
              : `${label} is within tolerance. Nothing to resolve.`}
          </p>
        ) : null}
        {history.length ? (
          <ol className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Decisions so far">
            {history.map((d) => (
              <li key={d.id} className="flex flex-col gap-1 rounded-control bg-surface-muted p-3">
                <span className="flex items-center justify-between gap-2">
                  <StatusChip
                    tone={d.decision === 'explained' ? 'success' : 'warning'}
                    icon={d.decision === 'flagged' ? Flag : undefined}
                  >
                    {d.decision === 'explained' ? 'Explained' : `Flagged to ${d.attendant?.name ?? 'attendant'}`}
                  </StatusChip>
                  <span className="text-12 text-text-muted">{when(d.decidedAt)}</span>
                </span>
                <span className="text-14 text-text">{d.note}</span>
                <span className="text-12 text-text-muted">{d.decidedBy.name ?? 'Someone'}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {needsDecision || history.length ? (
          canDecide ? (
            <form onSubmit={(e) => submit('explained', e)} noValidate className="flex flex-col gap-2">
              <label htmlFor="decision-note" className="text-13 font-medium text-text-secondary">
                Note for the record
              </label>
              <Input.TextArea
                id="decision-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                autoSize={{ minRows: 2, maxRows: 6 }}
                maxLength={1000}
                placeholder="What happened, in a sentence or two"
                status={problem ? 'error' : undefined}
                aria-invalid={problem ? true : undefined}
                aria-describedby="decision-hint"
              />
              <p id="decision-hint" className={cx('m-0 text-12', problem ? 'text-danger' : 'text-text-muted')}>
                {problem || 'Visible to the company admin and in the PDF export'}
              </p>
              {flaggable.length > 1 ? (
                <Select
                  aria-label="Shift to flag"
                  className="mt-1"
                  value={chosen?.shiftId ?? undefined}
                  onChange={setShiftId}
                  options={flaggable.map((s) => ({
                    value: s.shiftId!,
                    label: `Flag to ${s.attendant!.name ?? 'attendant'} · ${s.startedAt ? clock(s.startedAt) : ''}${s.volumeDifference ? ` · ${signedQuantity(s.volumeDifference, shifts!.unit, lineMeters(line).length > 0)}` : ''}`,
                  }))}
                />
              ) : null}
              {/* Side by side, as designed; the shift picker above says whose shift is flagged. */}
              <div className="mt-2 flex flex-wrap gap-2.5">
                <Button
                  kind="primary"
                  htmlType="submit"
                  icon={Check}
                  className="flex-1"
                  loading={busy === 'explained'}
                  disabled={busy !== null}
                >
                  Mark as explained
                </Button>
                <Button
                  icon={Flag}
                  onClick={() => submit('flagged')}
                  loading={busy === 'flagged'}
                  disabled={busy !== null || !chosen}
                  title={chosen?.attendant?.name ? `Flag ${chosen.attendant.name}'s shift` : undefined}
                >
                  Flag to attendant
                </Button>
              </div>
            </form>
          ) : (
            <p className="m-0 text-13 text-text-muted">Station managers and company admins decide on discrepancies.</p>
          )
        ) : null}
      </div>
    </Panel>
  );
}
