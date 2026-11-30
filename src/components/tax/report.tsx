'use client';

import { StatusChip } from '@/components/ui';
import { focusRing } from '@/components/ui/focus';
import { cx } from '@/lib/cx';
import {
  TAX_TYPE_ORDER,
  cents,
  monthLabel,
  pointName,
  stationEbm,
  taxTypeLabel,
  unsignedWhy,
  whole,
  type SaleReceipt,
  type VatReport,
} from './data';
import { cell, head, numCell } from './figures';

const totalCell = 'border-t border-border bg-surface-muted px-3 py-3 first:pl-5 last:pr-5';
const totalNum = cx(totalCell, 'text-right font-mono text-13 font-semibold whitespace-nowrap text-text');

const dayClock = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kigali' })
    .format(new Date(iso))
    .replace(',', '');

/** The month's figures beside the tax types: VAT, sales excluding it, refunds. */
export function MonthFigures({ report }: { report: VatReport }) {
  const figure = (label: string, value: string, note: string) => (
    <div className="flex flex-col gap-1.5">
      <span className="type-overline text-text-muted">{label}</span>
      <span className="flex items-baseline gap-1.5 whitespace-nowrap">
        <span className="text-14 font-medium text-text-secondary">RWF</span>
        <span className="font-mono text-22 leading-none font-medium tracking-n20 text-text">{value}</span>
      </span>
      <span className="text-12 text-text-secondary">{note}</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      {figure('VAT included', cents(report.totals.vat), 'The VAT in your sales')}
      {figure('Sales excl. VAT', cents(report.totals.excl_vat), 'Sales minus VAT')}
      {figure(
        'Refunds',
        whole(report.refunds.total),
        `VAT RWF ${cents(report.refunds.vat)} · ${whole(report.refunds.receipts)} refund ${report.refunds.receipts === 1 ? 'receipt' : 'receipts'}`,
      )}
    </div>
  );
}

/** Each station's month, under its branch ID at RRA, with where its receipts stand. */
export function StationTable({ report }: { report: VatReport }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-200 border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            <th scope="col" className={head}>
              Station
            </th>
            <th scope="col" className={head}>
              Branch
            </th>
            {['Sales', 'Sales incl. VAT', 'VAT', 'Excl. VAT'].map((h) => (
              <th key={h} scope="col" className={cx(head, 'text-right')}>
                {h}
              </th>
            ))}
            <th scope="col" className={head}>
              EBM
            </th>
          </tr>
        </thead>
        <tbody>
          {report.by_station.map((s) => {
            const ebm = stationEbm(s);
            return (
              <tr key={s.station_id}>
                <th scope="row" className={cx(cell, 'text-left text-14 font-normal whitespace-nowrap text-text')}>
                  {s.name}
                </th>
                <td className={cx(cell, 'font-mono text-13 text-text')}>{s.ebm.bhf_id ?? <span className="text-text-muted">—</span>}</td>
                <td className={numCell}>{whole(s.sales)}</td>
                <td className={numCell}>{whole(s.total)}</td>
                <td className={numCell}>{cents(s.vat)}</td>
                <td className={numCell}>{cents(s.excl_vat)}</td>
                <td className={cell}>
                  <StatusChip tone={ebm.tone}>{ebm.label}</StatusChip>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2} className={cx(totalCell, 'text-left text-14 font-semibold text-text')}>
              Total
            </th>
            <td className={totalNum}>{whole(report.totals.sales)}</td>
            <td className={totalNum}>{whole(report.totals.total)}</td>
            <td className={totalNum}>{cents(report.totals.vat)}</td>
            <td className={totalNum}>{cents(report.totals.excl_vat)}</td>
            <td className={totalCell} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

const linkLook = cx(
  'cursor-pointer rounded-badge border-0 bg-transparent p-0 text-13 font-medium whitespace-nowrap text-text hover:underline disabled:cursor-default disabled:opacity-60',
  focusRing,
);

/** The sales RRA has not signed yet: included in the figures, but each needs an EBM receipt before filing. */
export function UnsignedTable({
  rows,
  canRetry,
  retrying,
  onOpen,
  onRetry,
}: {
  rows: VatReport['unsigned']['data'];
  canRetry: boolean;
  retrying: string | null;
  onOpen: (r: SaleReceipt) => void;
  onRetry: (r: SaleReceipt) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-225 border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            {['Date', 'Station', 'Pump'].map((h) => (
              <th key={h} scope="col" className={head}>
                {h}
              </th>
            ))}
            <th scope="col" className={cx(head, 'text-right')}>
              Amount
            </th>
            <th scope="col" className={cx(head, 'text-right')}>
              VAT
            </th>
            <th scope="col" className={head}>
              Why
            </th>
            <th scope="col" className={head}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.receipt_id}>
              <td className={cx(cell, 'font-mono text-13 whitespace-nowrap text-text-secondary')}>{dayClock(r.at)}</td>
              <td className={cx(cell, 'text-14 whitespace-nowrap text-text')}>{r.station_name ?? '—'}</td>
              <td className={cx(cell, 'text-14 whitespace-nowrap text-text')}>{pointName(r)}</td>
              <td className={numCell}>{whole(r.total_amount)}</td>
              <td className={numCell}>{cents(r.vat_amount)}</td>
              <td className={cx(cell, 'text-14 text-text')}>{unsignedWhy(r)}</td>
              <td className={cx(cell, 'text-right')}>
                {r.status === 'failed' && canRetry ? (
                  <button type="button" className={linkLook} disabled={retrying !== null} onClick={() => onRetry(r)}>
                    {retrying === r.receipt_id ? 'Retrying…' : 'Retry'}
                  </button>
                ) : (
                  <button type="button" className={linkLook} onClick={() => onOpen(r)}>
                    Details
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The report as one table for Excel or PDF: tax types, stations, refunds and unsigned sales, each row named by its section. */
export function reportRows(report: VatReport): Array<Record<string, string | number>> {
  const types = TAX_TYPE_ORDER.map((t) => report.by_tax_type.find((r) => r.tax_type === t)).filter(Boolean) as VatReport['by_tax_type'];
  const month = monthLabel(report.month);
  return [
    ...types.map((t) => ({
      section: 'By tax type',
      name: taxTypeLabel(t.tax_type, t.tax_rate),
      branch: '',
      sales: t.sales,
      total: t.total,
      vat: cents(t.vat),
      excl: cents(t.excl_vat),
      note: '',
    })),
    { section: 'By tax type', name: 'Total', branch: '', sales: report.totals.sales, total: report.totals.total, vat: cents(report.totals.vat), excl: cents(report.totals.excl_vat), note: month },
    ...report.by_station.map((s) => ({
      section: 'By station',
      name: s.name,
      branch: s.ebm.bhf_id ?? '',
      sales: s.sales,
      total: s.total,
      vat: cents(s.vat),
      excl: cents(s.excl_vat),
      note: stationEbm(s).label,
    })),
    {
      section: 'Refunds',
      name: `${report.refunds.receipts} refund receipts`,
      branch: '',
      sales: '',
      total: report.refunds.total,
      vat: cents(report.refunds.vat),
      excl: '',
      note: 'Undone sales RRA had signed; not in the totals',
    },
    ...report.unsigned.data.map((r) => ({
      section: 'Not yet signed by RRA',
      name: `${dayClock(r.at)} · ${r.station_name ?? ''} · ${pointName(r)}`,
      branch: '',
      sales: '',
      total: r.total_amount,
      vat: cents(r.vat_amount),
      excl: '',
      note: unsignedWhy(r),
    })),
  ];
}

export const REPORT_COLUMNS = [
  { header: 'Section', key: 'section' },
  { header: 'Name', key: 'name' },
  { header: 'Branch', key: 'branch' },
  { header: 'Sales', key: 'sales' },
  { header: 'Sales incl. VAT (RWF)', key: 'total' },
  { header: 'VAT (RWF)', key: 'vat' },
  { header: 'Excl. VAT (RWF)', key: 'excl' },
  { header: 'Note', key: 'note' },
];
