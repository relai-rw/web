'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Dropdown } from 'antd';
import { CalendarDays, ChevronDown, type LucideIcon } from 'lucide-react';
import { Banner, Button } from '@/components/ui';
import { focusRing } from '@/components/ui/focus';
import { compact, niceMax } from '@/components/overview/BarChart';
import { cx } from '@/lib/cx';
import { formatMeter, productName } from '@/lib/product-types';
import {
  TAX_TYPE_ORDER,
  cents,
  kigaliDay,
  monthLabel,
  recentMonths,
  taxTypeLabel,
  whole,
  type EbmDevice,
  type VatSummary,
  type VatTotals,
} from './data';

/* ------------------------------------------------------------------- tabs */

const TABS = [
  { href: '/tax', label: 'Overview' },
  { href: '/tax/receipts', label: 'EBM receipts' },
  { href: '/tax/report', label: 'Monthly VAT report' },
  { href: '/tax/settings', label: 'EBM settings' },
];

/** The four pages of Tax and EBM, as the design's tabs under the title. */
export function TaxTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Tax and EBM" className="flex gap-7 overflow-x-auto border-b border-border">
      {TABS.map((t) => {
        const on = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={cx(
              '-mb-px border-b-2 pb-2.5 text-14 whitespace-nowrap no-underline transition-colors',
              on ? 'border-text font-semibold text-text' : 'border-transparent font-medium text-text-secondary hover:text-text',
              focusRing,
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** The header's month: a button that lists the last twelve months. */
export function MonthPicker({ month, onChange, now }: { month: string; onChange: (m: string) => void; now: number }) {
  const items = recentMonths(now).map((m) => ({ key: m, label: monthLabel(m) }));
  return (
    <Dropdown
      trigger={['click']}
      menu={{ items, selectable: true, selectedKeys: [month], onClick: ({ key }) => onChange(String(key)) }}
    >
      <Button icon={CalendarDays} aria-label={`Month: ${monthLabel(month)}`}>
        <span className="inline-flex items-center gap-1.5">
          {monthLabel(month)}
          <ChevronDown size={14} aria-hidden />
        </span>
      </Button>
    </Dropdown>
  );
}

/* ------------------------------------------------------------------ tiles */

/**
 * A KPI as the design draws it on this page: the overline and icon, the figure
 * in Geist Mono, and a short line under it in the success colour.
 */
export function Tile({
  label,
  icon: Icon,
  prefix,
  value,
  suffix,
  note,
  noteTone = 'success',
}: {
  label: string;
  icon: LucideIcon;
  prefix?: string;
  value: ReactNode;
  suffix?: string;
  note: ReactNode;
  noteTone?: 'success' | 'muted' | 'warning';
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3.5 rounded-card border border-border bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="type-overline text-text-muted">{label}</span>
        <Icon size={16} aria-hidden className="text-text-muted" />
      </div>
      <div className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap">
        {prefix ? <span className="text-14 font-medium text-text-secondary">{prefix}</span> : null}
        {/* 24px rather than the overview's 30: a VAT figure with cents must fit a quarter of the page. */}
        <span className="font-mono text-24 leading-none font-medium tracking-n20 text-text">{value}</span>
        {suffix ? <span className="text-14 font-medium text-text-secondary">{suffix}</span> : null}
      </div>
      <p
        className={cx(
          'm-0 text-12 font-medium',
          noteTone === 'success' ? 'text-success' : noteTone === 'warning' ? 'text-warning' : 'text-text-muted',
        )}
      >
        {note}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ chart */

/**
 * VAT per day: a bar for each day of the month so far, today in a lighter bar
 * while it is still filling, the top of the axis written above.
 */
export function VatDayChart({ days, today }: { days: VatSummary['days']; today: string | null }) {
  const top = niceMax(Math.max(...days.map((d) => d.vat), 0));
  const last = days.length - 1;
  const label = (i: number) => {
    const d = Number(days[i].day.slice(8, 10));
    if (i === 0) return `${d} ${new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${days[i].day}T12:00:00Z`))}`;
    // The 8th, 15th, 22nd and the last day, as the design labels the axis; none crowding the last.
    if (i === last || (d % 7 === 1 && last - i > 2)) return String(d);
    return '';
  };
  const summary = `VAT per day, RWF: ${days.map((d) => `${d.day} ${cents(d.vat)}`).join(', ')}`;
  return (
    <figure className="m-0 flex flex-col gap-3">
      <span aria-hidden className="font-mono text-11 text-text-muted">
        RWF {compact(top)}
      </span>
      <div role="img" aria-label={summary} className="flex h-47.5 items-end gap-1 border-b border-border">
        {days.map((d) => {
          const pct = top > 0 ? Math.max((d.vat / top) * 100, d.vat > 0 ? 1.5 : 0) : 0;
          return (
            <div
              key={d.day}
              title={`${d.day}: RWF ${cents(d.vat)}`}
              className={cx('min-w-0 flex-1 rounded-t-badge', d.day === today ? 'bg-chart-seq-2' : 'bg-chart-2')}
              style={{ height: `${pct}%` }}
            />
          );
        })}
      </div>
      <div aria-hidden className="flex gap-1">
        {days.map((d, i) => (
          <span key={d.day} className="min-w-0 flex-1 overflow-visible text-center font-mono text-11 whitespace-nowrap text-text-muted">
            {label(i)}
          </span>
        ))}
      </div>
    </figure>
  );
}

/* ----------------------------------------------------------------- tables */

export const head = 'px-3 py-2.5 text-left type-overline text-11 font-medium whitespace-nowrap text-text-muted first:pl-5 last:pr-5';
export const cell = 'border-t border-border px-3 py-3 first:pl-5 last:pr-5';
export const numCell = cx(cell, 'text-right font-mono text-13 whitespace-nowrap text-text');
const totalCell = 'border-t border-border bg-surface-muted px-3 py-3 first:pl-5 last:pr-5';

/** VAT by tax type, in the design's order with a total row. With `exclVat`, the report's fourth column. */
export function TaxTypeTable({ rows, totals, exclVat = false }: { rows: VatSummary['by_tax_type']; totals: VatTotals; exclVat?: boolean }) {
  const sorted = TAX_TYPE_ORDER.map((t) => rows.find((r) => r.tax_type === t)).filter((r): r is VatSummary['by_tax_type'][number] => !!r);
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            <th scope="col" className={head}>
              {exclVat ? 'Tax type' : 'Type'}
            </th>
            <th scope="col" className={cx(head, 'text-right')}>
              {exclVat ? 'Sales incl. VAT' : 'Sales'}
            </th>
            <th scope="col" className={cx(head, 'text-right')}>
              VAT
            </th>
            {exclVat ? (
              <th scope="col" className={cx(head, 'text-right')}>
                Excl. VAT
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.tax_type}>
              <th scope="row" className={cx(cell, 'text-left text-14 font-normal whitespace-nowrap text-text')}>
                {taxTypeLabel(r.tax_type, r.tax_rate)}
              </th>
              <td className={numCell}>{whole(r.total)}</td>
              <td className={numCell}>{cents(r.vat)}</td>
              {exclVat ? <td className={numCell}>{r.excl_vat ? cents(r.excl_vat) : '0'}</td> : null}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className={cx(totalCell, 'text-left text-14 font-semibold text-text')}>
              Total
            </th>
            <td className={cx(totalCell, 'text-right font-mono text-13 font-semibold text-text')}>{whole(totals.total)}</td>
            <td className={cx(totalCell, 'text-right font-mono text-13 font-semibold text-text')}>{cents(totals.vat)}</td>
            {exclVat ? (
              <td className={cx(totalCell, 'text-right font-mono text-13 font-semibold text-text')}>{cents(totals.excl_vat)}</td>
            ) : null}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** VAT by product, each with the tax it was sold with. */
export function ProductTable({ rows, totals }: { rows: VatSummary['by_product']; totals: VatTotals }) {
  if (rows.length === 0) return <p className="m-0 px-5 py-10 text-center text-14 text-text-secondary">No sales this month.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-180 border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            <th scope="col" className={head}>
              Product
            </th>
            <th scope="col" className={head}>
              Tax
            </th>
            {['Quantity', 'Sales incl. VAT', 'VAT', 'Excl. VAT'].map((h) => (
              <th key={h} scope="col" className={cx(head, 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.product_type}-${r.tax_type}-${r.tax_rate}`}>
              <th scope="row" className={cx(cell, 'text-left text-14 font-normal whitespace-nowrap text-text')}>
                {productName(r.product_type)}
              </th>
              <td className={cx(cell, 'text-14 whitespace-nowrap text-text')}>{taxTypeLabel(r.tax_type, r.tax_rate)}</td>
              <td className={numCell}>{formatMeter(r.quantity, r.unit)}</td>
              <td className={numCell}>{whole(r.total)}</td>
              <td className={numCell}>{cents(r.vat)}</td>
              <td className={numCell}>{cents(r.excl_vat)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3} className={cx(totalCell, 'text-left text-14 font-semibold text-text')}>
              Total
            </th>
            <td className={cx(totalCell, 'text-right font-mono text-13 font-semibold text-text')}>{whole(totals.total)}</td>
            <td className={cx(totalCell, 'text-right font-mono text-13 font-semibold text-text')}>{cents(totals.vat)}</td>
            <td className={cx(totalCell, 'text-right font-mono text-13 font-semibold text-text')}>{cents(totals.excl_vat)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** A panel's quiet line while there is nothing to show. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="m-0 px-5 py-10 text-center text-14 text-text-secondary">{children}</p>;
}

/** "09:24 today", "yesterday at 18:02", "24 Nov at 09:24": when RRA last answered. */
export function answeredAt(iso: string, now = Date.now()): string {
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kigali' }).format(new Date(iso));
  const day = (at: number) => kigaliDay(at);
  if (day(Date.parse(iso)) === day(now)) return `${time} today`;
  if (day(Date.parse(iso)) === day(now - 86_400_000)) return `yesterday at ${time}`;
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Kigali' }).format(new Date(iso));
  return `${date} at ${time}`;
}

/**
 * The station's connection to RRA, above the figures: connected (with RRA's
 * device numbers), paused, not accepted yet, or not set up.
 */
export function EbmBanner({
  device,
  lastSigned,
  canSetUp,
  onSettings,
}: {
  device: EbmDevice | null;
  lastSigned: string | null;
  canSetUp: boolean;
  onSettings: () => void;
}) {
  const settings = { label: canSetUp && !device ? 'Set up EBM' : 'EBM settings', onClick: onSettings };
  if (!device) {
    return (
      <Banner tone="warning" title="This station is not connected to RRA’s EBM" action={settings}>
        Every sale records its VAT, but RRA signs no receipt until the station’s EBM device is set up.
      </Banner>
    );
  }
  const env = device.environment === 'production' ? 'production' : 'sandbox';
  if (device.status === 'paused') {
    return (
      <Banner tone="warning" title={`EBM ${env} · paused`} action={settings}>
        Sales are kept and go to RRA when sending is resumed.
      </Banner>
    );
  }
  if (device.status === 'new') {
    return (
      <Banner tone="warning" title="RRA has not accepted this station’s device yet" action={settings}>
        {device.last_error ? `RRA answered: ${device.last_error}` : 'Set it up again in EBM settings.'}
      </Banner>
    );
  }
  const parts = [
    device.sdc_id ? `SDC ID ${device.sdc_id}` : null,
    device.mrc_no ? `MRC ${device.mrc_no}` : null,
    lastSigned ? `RRA last answered at ${answeredAt(lastSigned)}` : 'No receipt signed yet',
  ].filter(Boolean);
  return (
    <Banner tone="info" title={`EBM ${env} · connected`} action={settings}>
      {parts.join(' · ')}
    </Banner>
  );
}
