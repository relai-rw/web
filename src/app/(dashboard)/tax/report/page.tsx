'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import ExportButton, { exportToExcel } from '@/components/ExportButton';
import { Banner, PageHeader, Panel } from '@/components/ui';
import { PanelError, PanelSkeleton } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { daysSoFar, getVatReport, monthLabel, monthOf, retryReceipt, whole, type SaleReceipt } from '@/components/tax/data';
import { Empty, MonthPicker, TaxTabs, TaxTypeTable } from '@/components/tax/figures';
import { ReceiptDrawer } from '@/components/tax/receipts';
import { MonthFigures, REPORT_COLUMNS, StationTable, UnsignedTable, reportRows } from '@/components/tax/report';
import { useAuthStore } from '@/store/auth-store';
import { useStationStore } from '@/store/station-store';

/**
 * Tax and EBM · Monthly VAT report: a month's figures for the VAT declaration.
 * A company admin sees every station of the company; a station manager their
 * station; the platform admin the company of the station chosen.
 */
export default function VatReportPage() {
  const { currentStation } = useStationStore();
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const [now] = useState(() => Date.now());
  const [month, setMonth] = useState(() => monthOf(now));
  const [open, setOpen] = useState<SaleReceipt | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; title: string } | null>(null);
  const [companyName, setCompanyName] = useState<string | null>(null);

  const companyWide = role === 'ADMIN' || role === 'SUPERADMIN';
  const companyId = role === 'ADMIN' ? user?.companyId : role === 'SUPERADMIN' ? currentStation?.companyId : undefined;
  const scope =
    role === 'MANAGER'
      ? currentStation
        ? { station_id: currentStation.id }
        : null
      : role === 'SUPERADMIN'
        ? companyId
          ? { company_id: companyId }
          : null
        : {};
  const key = scope ? `${month}|${JSON.stringify(scope)}` : null;
  const report = usePolled(key, () => getVatReport({ month, ...scope }), 120_000);

  useEffect(() => {
    if (!companyWide || !companyId) return;
    let live = true;
    api
      .get(`/companies/${companyId}`)
      .then((r) => live && setCompanyName((r.data as { name?: string })?.name ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [companyWide, companyId]);

  const retry = async (r: SaleReceipt) => {
    setRetrying(r.receipt_id);
    setNotice(null);
    try {
      await retryReceipt(r.receipt_id);
      setNotice({ tone: 'success', title: 'Sent to RRA again.' });
      report.reload();
    } catch (e) {
      setNotice({ tone: 'danger', title: e instanceof Error ? e.message : 'It could not be sent again.' });
    } finally {
      setRetrying(null);
    }
  };

  const r = report.data;
  const days = daysSoFar(month, now);
  const complete = r ? r.complete : month !== monthOf(now);
  const who = companyWide ? `${companyName ?? 'Company'} · all stations` : (currentStation?.name ?? 'Your station');
  const when = complete ? monthLabel(month) : `${monthLabel(month)}, 1 to ${days} so far`;
  const filename = `vat-report-${month}`;
  const title = `Monthly VAT report · ${who} · ${when}`;
  const toSign = r?.unsigned.total ?? 0;

  return (
    <>
      <PageHeader
        title="Monthly VAT report"
        description={`${who} · ${when}`}
        actions={
          <>
            <MonthPicker month={month} onChange={setMonth} now={now} />
            <ExportButton data={r ? reportRows(r) : []} columns={REPORT_COLUMNS} filename={filename} title={title} />
          </>
        }
      />
      <TaxTabs />

      <Banner
        tone="info"
        title="Figures for the VAT declaration"
        action={r ? { label: 'Export Excel', onClick: () => void exportToExcel({ data: reportRows(r), columns: REPORT_COLUMNS, filename, title }) } : undefined}
      >
        Every sale’s VAT as recorded at the pump. Export to Excel or PDF for your accountant
        {r ? (toSign > 0 ? `; ${whole(toSign)} ${toSign === 1 ? 'sale still needs' : 'sales still need'} an EBM receipt.` : '.') : '.'}
      </Banner>
      {notice ? <Banner tone={notice.tone} title={notice.title} /> : null}

      {report.error && !r ? (
        <Panel title="Monthly VAT report">
          <PanelError message="The report could not be loaded." onRetry={report.reload} />
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Panel
              title="By tax type"
              meta={`${companyWide ? 'All stations' : (currentStation?.name ?? '')} · EBM codes`}
              padded={false}
              className="xl:col-span-2 xl:self-start"
            >
              {r ? (
                <TaxTypeTable rows={r.by_tax_type} totals={r.totals} exclVat />
              ) : (
                <div className="p-5">
                  <PanelSkeleton rows={5} />
                </div>
              )}
            </Panel>
            <Panel
              title={complete ? monthLabel(month) : 'This month'}
              meta={
                r
                  ? `${whole(r.totals.sales)} sales${r.by_station.length > 1 ? ` across ${r.by_station.length} stations` : ''}`
                  : ' '
              }
              className="xl:self-start"
            >
              {r ? <MonthFigures report={r} /> : <PanelSkeleton rows={6} />}
            </Panel>
          </div>

          <Panel title="By station" meta="Each station sends its sales to RRA under its own branch ID" padded={false}>
            {r ? (
              r.by_station.length ? (
                <StationTable report={r} />
              ) : (
                <Empty>No stations yet.</Empty>
              )
            ) : (
              <div className="p-5">
                <PanelSkeleton rows={4} />
              </div>
            )}
          </Panel>

          <Panel
            title="Not yet signed by RRA"
            meta="Included in the figures above; they need an EBM receipt before you file"
            padded={false}
          >
            {!r ? (
              <div className="p-5">
                <PanelSkeleton rows={3} />
              </div>
            ) : r.unsigned.data.length === 0 ? (
              <Empty>
                {r.by_station.every((s) => s.ebm.status === 'none')
                  ? 'No station is connected to RRA’s EBM yet, so no sale is waiting for a receipt.'
                  : 'RRA has signed every sale sent to it this month.'}
              </Empty>
            ) : (
              <>
                <UnsignedTable rows={r.unsigned.data} canRetry retrying={retrying} onOpen={setOpen} onRetry={(x) => void retry(x)} />
                {r.unsigned.total > r.unsigned.data.length ? (
                  <p className="m-0 border-t border-border px-5 py-3 text-13 text-text-secondary">
                    Showing the latest {whole(r.unsigned.data.length)} of {whole(r.unsigned.total)}. EBM receipts lists them all.
                  </p>
                ) : null}
              </>
            )}
          </Panel>
        </>
      )}

      {open ? <ReceiptDrawer row={open} canRetry onClose={() => setOpen(null)} onRetried={report.reload} /> : null}
    </>
  );
}
