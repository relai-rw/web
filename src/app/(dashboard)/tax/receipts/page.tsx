'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ExportButton from '@/components/ExportButton';
import { Banner, Button, PageHeader, Panel } from '@/components/ui';
import { PanelError, PanelSkeleton } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { cx } from '@/lib/cx';
import {
  cents,
  customerText,
  getAllSaleReceipts,
  getSaleReceiptPage,
  getVatSummary,
  kigaliDay,
  payLabel,
  pointName,
  receiptNumber,
  receiptState,
  retryReceipt,
  whole,
  type SaleReceipt,
  type SaleReceiptPage,
} from '@/components/tax/data';
import { EbmBanner, Empty, TaxTabs } from '@/components/tax/figures';
import { useDevice, useLastSigned } from '@/components/tax/hooks';
import {
  FilterChips,
  RangeButton,
  ReceiptDrawer,
  ReceiptsTable,
  failedSummary,
  rangeLong,
  rangeWindow,
  receiptTime,
  type DayRange,
  type Filter,
} from '@/components/tax/receipts';
import { useAuthStore } from '@/store/auth-store';
import { useStationStore } from '@/store/station-store';

/** Rows per page, as the transactions list shows them. */
const PAGE = 12;

/** Tax and EBM · EBM receipts: each sale's receipt from RRA, for a day or a few. */
export default function EbmReceiptsPage() {
  const router = useRouter();
  const { currentStation } = useStationStore();
  const role = useAuthStore((s) => s.user?.role);
  const stationId = currentStation?.id ?? null;
  const [now] = useState(() => Date.now());
  const [range, setRange] = useState<DayRange>(() => ({ from: kigaliDay(now), to: kigaliDay(now) }));
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<SaleReceipt | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; title: string } | null>(null);
  const [nonce, setNonce] = useState(0);
  const canRetry = role === 'ADMIN' || role === 'MANAGER' || role === 'SUPERADMIN';

  // A new station, period or filter goes back to the first page.
  const filterKey = JSON.stringify([stationId, range, filter]);
  const [lastKey, setLastKey] = useState(filterKey);
  if (filterKey !== lastKey) {
    setLastKey(filterKey);
    setPage(1);
  }

  const window_ = rangeWindow(range);
  const oneDay = range.from === range.to;
  const { device } = useDevice(stationId);
  const lastSigned = useLastSigned(stationId, device?.status === 'active');
  const periodKey = stationId ? `${stationId}|${range.from}|${range.to}|${nonce}` : null;
  const summary = usePolled(periodKey, () => getVatSummary({ station_id: stationId!, ...window_ }), 60_000);
  const failed = usePolled(
    periodKey,
    () => getSaleReceiptPage({ station_id: stationId!, ...window_, status: 'failed', limit: 100 }),
    60_000,
  );

  // The page keeps showing, dimmed, while the next one loads; rows from another station never show.
  const [result, setResult] = useState<{ key: string; station: string; data: SaleReceiptPage } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const requestKey = JSON.stringify([filterKey, page, nonce]);
  const { from: rangeFrom, to: rangeTo } = range;
  useEffect(() => {
    if (!stationId) return;
    let live = true;
    const w = rangeWindow({ from: rangeFrom, to: rangeTo });
    getSaleReceiptPage({ station_id: stationId, ...w, status: filter === 'all' ? undefined : filter, page, limit: PAGE })
      .then((data) => live && setResult({ key: requestKey, station: stationId, data }))
      .catch((err: Error) => live && setError({ key: requestKey, message: err.message }));
    return () => {
      live = false;
    };
  }, [stationId, filter, page, rangeFrom, rangeTo, requestKey]);
  const shown = result?.station === stationId ? result.data : null;
  const listFailed = error?.key === requestKey;
  const loading = !listFailed && result?.key !== requestKey;
  const reload = () => setNonce((n) => n + 1);

  const retry = async (rows: SaleReceipt[]) => {
    setNotice(null);
    let done = 0;
    let lastError = '';
    for (const r of rows) {
      setRetrying(r.receipt_id);
      try {
        await retryReceipt(r.receipt_id);
        done++;
      } catch (e) {
        lastError = e instanceof Error ? e.message : 'It could not be sent again.';
      }
    }
    setRetrying(null);
    setNotice(
      lastError
        ? { tone: 'danger', title: done ? `${done} sent to RRA again; ${rows.length - done} could not be: ${lastError}` : lastError }
        : { tone: 'success', title: done === 1 ? 'Sent to RRA again.' : `${done} sales sent to RRA again.` },
    );
    reload();
  };

  if (!stationId || !currentStation) {
    return <PageHeader title="EBM receipts" description="Choose a station in the sidebar to see its receipts." />;
  }

  const rows = shown?.data ?? [];
  const total = shown?.total ?? 0;
  const first = total === 0 ? 0 : (page - 1) * PAGE + 1;
  const last = Math.min(page * PAGE, total);
  const failedRows = failed.data?.data ?? [];
  const failedTotal = failed.data?.total ?? 0;
  const banner = failedTotal > 0 ? failedSummary(failedRows, failedTotal, oneDay) : null;
  const s = summary.data;
  const salesTitle = s
    ? `${whole(s.totals.sales)} ${s.totals.sales === 1 ? 'sale' : 'sales'} ${oneDay && range.from === kigaliDay(now) ? 'today' : oneDay ? 'that day' : 'in these days'}`
    : 'Sales';

  return (
    <>
      <PageHeader
        title="EBM receipts"
        description={`${currentStation.name} · ${rangeLong(range)} · every sale goes to RRA when it is recorded`}
        actions={
          <>
            <RangeButton value={range} onChange={setRange} now={now} />
            <ExportButton
              filename={`${currentStation.name}-ebm-receipts-${range.from}${oneDay ? '' : `-to-${range.to}`}`}
              title={`EBM receipts · ${currentStation.name} · ${rangeLong(range)}`}
              data={[]}
              load={async () =>
                (await getAllSaleReceipts({ station_id: stationId, ...window_, status: filter === 'all' ? undefined : filter })).map((r) => {
                  const sign = r.rcpt_ty_cd === 'R' ? -1 : 1;
                  return {
                    time: receiptTime(r.at, oneDay),
                    pump: pointName(r),
                    customer: customerText(r) ?? '',
                    amount: sign * r.total_amount,
                    vat: cents(sign * r.vat_amount),
                    payment: payLabel(r.payment_method, r.other_method),
                    receipt: receiptNumber(r) ?? '',
                    status: receiptState(r).label,
                  };
                })
              }
              columns={[
                { header: 'Time', key: 'time' },
                { header: 'Pump', key: 'pump' },
                { header: 'Customer', key: 'customer' },
                { header: 'Amount (RWF)', key: 'amount' },
                { header: 'VAT (RWF)', key: 'vat' },
                { header: 'Payment', key: 'payment' },
                { header: 'EBM receipt', key: 'receipt' },
                { header: 'Status', key: 'status' },
              ]}
            />
          </>
        }
      />
      <TaxTabs />

      {notice ? <Banner tone={notice.tone} title={notice.title} /> : null}
      {banner ? (
        <Banner
          tone="danger"
          title={banner.title}
          action={canRetry && retrying === null ? { label: banner.action, onClick: () => void retry(failedRows) } : undefined}
        >
          {banner.detail}
        </Banner>
      ) : device !== undefined && device?.status !== 'active' ? (
        <EbmBanner
          device={device}
          lastSigned={lastSigned}
          canSetUp={role === 'ADMIN' || role === 'MANAGER' || role === 'SUPERADMIN'}
          onSettings={() => router.push('/tax/settings')}
        />
      ) : null}

      <FilterChips value={filter} counts={shown?.counts ?? null} onChange={setFilter} />

      <Panel
        title={salesTitle}
        meta={s ? `RWF ${whole(s.totals.total)} · VAT RWF ${cents(s.totals.vat)}` : ' '}
        padded={false}
      >
        {listFailed ? (
          <div className="p-5">
            <PanelError message="The receipts could not be loaded." onRetry={reload} />
          </div>
        ) : !shown ? (
          <div className="p-5">
            <PanelSkeleton rows={6} />
          </div>
        ) : rows.length === 0 ? (
          <Empty>
            {device === null
              ? 'No receipts: this station is not connected to RRA’s EBM, so its sales are not sent to RRA.'
              : filter !== 'all'
                ? 'No receipts match this filter.'
                : 'No receipts for these days yet.'}
          </Empty>
        ) : (
          <div className={cx('transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
            <ReceiptsTable
              rows={rows}
              oneDay={oneDay}
              canRetry={canRetry}
              retrying={retrying}
              onOpen={setOpen}
              onRetry={(r) => void retry([r])}
            />
          </div>
        )}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
          <p className="m-0 text-13 text-text-secondary" aria-live="polite">
            {total === 0 ? 'No results' : `Showing ${whole(first)} to ${whole(last)} of ${whole(total)}`}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <p className="m-0 text-13 text-text-secondary">
              A receipt waits while RRA can’t be reached; Relai keeps sending it for about seven hours.
            </p>
            {total > PAGE ? (
              <div className="flex gap-2">
                <Button icon={ChevronLeft} disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button icon={ChevronRight} iconPlacement="end" disabled={last >= total || loading} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        </footer>
      </Panel>

      {open ? <ReceiptDrawer row={open} canRetry={canRetry} onClose={() => setOpen(null)} onRetried={reload} /> : null}
    </>
  );
}
