'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banknote, Calculator, ReceiptText, ShieldCheck } from 'lucide-react';
import ExportButton from '@/components/ExportButton';
import { PageHeader, Panel } from '@/components/ui';
import { PanelError, PanelSkeleton } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { getVatSummary, kigaliDay, monthLabel, monthOf, monthWindow, periodText, cents, whole } from '@/components/tax/data';
import { EbmBanner, MonthPicker, ProductTable, TaxTabs, TaxTypeTable, Tile, VatDayChart } from '@/components/tax/figures';
import { useDevice, useLastSigned } from '@/components/tax/hooks';
import { useAuthStore } from '@/store/auth-store';
import { useStationStore } from '@/store/station-store';

/** Tax and EBM · Overview: the station's VAT this month and how much of it RRA has signed. */
export default function TaxOverviewPage() {
  const router = useRouter();
  const { currentStation } = useStationStore();
  const role = useAuthStore((s) => s.user?.role);
  const stationId = currentStation?.id ?? null;
  const [now] = useState(() => Date.now());
  const [month, setMonth] = useState(() => monthOf(now));
  const current = month === monthOf(now);
  const period = periodText(month, now);

  const summary = usePolled(
    stationId ? `${stationId}|${month}` : null,
    () => getVatSummary({ station_id: stationId!, ...monthWindow(month) }),
    120_000,
  );
  const { device } = useDevice(stationId);
  const lastSigned = useLastSigned(stationId, device?.status === 'active');

  if (!stationId || !currentStation) {
    return <PageHeader title="Tax and EBM" description="Choose a station in the sidebar to see its VAT." />;
  }

  const s = summary.data;
  // The days of the month so far; a past month shows all of them.
  const days = s ? s.days.filter((d) => d.day <= kigaliDay(now)) : [];
  const shortPeriod = period.replace(/ \d{4}$/, '');

  return (
    <>
      <PageHeader
        title="Tax and EBM"
        description={`${currentStation.name} · ${period} · VAT recorded on every sale`}
        actions={
          <>
            <MonthPicker month={month} onChange={setMonth} now={now} />
            <ExportButton
              filename={`${currentStation.name}-vat-${month}`}
              title={`VAT per day · ${currentStation.name} · ${monthLabel(month)}`}
              data={days.map((d) => ({ day: d.day, sales: d.sales, total: d.total, vat: cents(d.vat), excl: cents(d.total - d.vat) }))}
              columns={[
                { header: 'Day', key: 'day' },
                { header: 'Sales', key: 'sales' },
                { header: 'Sales incl. VAT (RWF)', key: 'total' },
                { header: 'VAT (RWF)', key: 'vat' },
                { header: 'Excl. VAT (RWF)', key: 'excl' },
              ]}
            />
          </>
        }
      />
      <TaxTabs />

      {device !== undefined ? (
        <EbmBanner
          device={device}
          lastSigned={lastSigned}
          canSetUp={role === 'ADMIN' || role === 'MANAGER' || role === 'SUPERADMIN'}
          onSettings={() => router.push('/tax/settings')}
        />
      ) : null}

      {summary.error && !s ? (
        <Panel title="VAT this month">
          <PanelError message="The VAT figures could not be loaded." onRetry={summary.reload} />
        </Panel>
      ) : (
        <>
          <section aria-label="This month" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {s ? (
              <>
                <Tile
                  label={current ? 'VAT this month' : `VAT in ${monthLabel(month).split(' ')[0]}`}
                  icon={ReceiptText}
                  prefix="RWF"
                  value={cents(s.totals.vat)}
                  note={`${shortPeriod} · ${whole(s.totals.sales)} sales`}
                />
                <Tile label="Sales incl. VAT" icon={Banknote} prefix="RWF" value={whole(s.totals.total)} note="Pump prices include VAT" />
                <Tile label="Excl. VAT" icon={Calculator} prefix="RWF" value={cents(s.totals.excl_vat)} note="Sales minus VAT" />
                <Tile
                  label="Signed by EBM"
                  icon={ShieldCheck}
                  value={whole(s.ebm.sales_signed)}
                  suffix={`of ${whole(s.totals.sales)}`}
                  note={
                    device
                      ? `${whole(s.ebm.waiting)} waiting · ${whole(s.ebm.failed)} failed`
                      : 'Not connected to RRA'
                  }
                  noteTone={device ? (s.ebm.failed > 0 ? 'warning' : 'success') : 'muted'}
                />
              </>
            ) : (
              Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-31 animate-pulse rounded-card border border-border bg-surface motion-reduce:animate-none" />
              ))
            )}
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Panel
              title="VAT per day"
              meta={`RWF · ${shortPeriod}${current ? ' · today so far in a lighter bar' : ''}`}
              className="xl:col-span-2"
            >
              {s ? <VatDayChart days={days} today={current ? kigaliDay(now) : null} /> : <PanelSkeleton rows={6} />}
            </Panel>
            <Panel title="By tax type" meta="EBM codes, as on the receipts" padded={false} className="xl:self-start">
              {s ? (
                <TaxTypeTable rows={s.by_tax_type} totals={s.totals} />
              ) : (
                <div className="p-5">
                  <PanelSkeleton rows={5} />
                </div>
              )}
            </Panel>
          </div>

          <Panel title="By product" meta="Each sale keeps the tax type it was recorded with" padded={false}>
            {s ? (
              <ProductTable rows={s.by_product} totals={s.totals} />
            ) : (
              <div className="p-5">
                <PanelSkeleton rows={4} />
              </div>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
