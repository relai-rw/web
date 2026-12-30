'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { App, DatePicker, Tabs } from 'antd';
import dayjs from 'dayjs';
import { CalendarDays, CheckCheck, ChevronDown, Fuel, Gauge, Receipt, RefreshCw, TriangleAlert } from 'lucide-react';
import ExportButton from '@/components/ExportButton';
import { Banner, Button, KpiTile, PageHeader, Panel } from '@/components/ui';
import { PanelError, PanelSkeleton, num } from '@/components/overview/panels';
import {
  AttendantTable,
  PaymentTable,
  PumpTable,
  ResolvePanel,
  ShiftPanel,
  TankTable,
  expectedNote,
  lineMeters,
  meterVariance,
  movedText,
  readByIndex,
} from '@/components/reconciliation/views';
import { ChargingSection } from '@/components/reconciliation/charging';
import {
  decide,
  generateReport,
  getPumpShifts,
  getReport,
  latestReportDate,
  markReviewed,
  type PumpShifts,
  type Report,
} from '@/components/reconciliation/types';
import { cx } from '@/lib/cx';
import { formatLitres, formatMeter, pointLabel, productName, productSetName, pumpProducts } from '@/lib/product-types';
import { useAuthStore } from '@/store/auth-store';
import { useStationStore } from '@/store/station-store';
import { fullDate } from '@/lib/dates';
import { lastRun, todayKigali, whenFull, yesterdayKigali } from '@/components/reconciliation/days';

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const longDate = (d: string) => fullDate(new Date(`${d}T12:00:00Z`), 'UTC');

export default function ReconciliationPage() {
  return (
    <Suspense>
      <ReconciliationView />
    </Suspense>
  );
}

function ReconciliationView() {
  const { modal } = App.useApp();
  const router = useRouter();
  const params = useSearchParams();
  const { currentStation } = useStationStore();
  const role = useAuthStore((s) => s.user?.role);
  // The platform admin reads reports too, but building, deciding and signing
  // off are the company's (the API refuses them).
  const canDecide = role === 'ADMIN' || role === 'MANAGER';
  const stationId = currentStation?.id ?? null;

  const asked = params.get('date');
  const [date, setDate] = useState<string | null>(isDay(asked) ? asked : null);
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'generate' | 'review' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [shifts, setShifts] = useState<{ key: string; data: PumpShifts | null; error: string | null } | null>(null);
  const [nonce, setNonce] = useState(0);
  const [tab, setTab] = useState<'pump' | 'attendant' | 'payment'>('pump');

  // With no date asked for, open the latest report there is.
  useEffect(() => {
    if (!stationId || date) return;
    latestReportDate(stationId)
      .then((d) => setDate(d ?? yesterdayKigali()))
      .catch(() => setDate(yesterdayKigali()));
  }, [stationId, date]);

  const reportKey = stationId && date ? `${stationId}|${date}|${nonce}` : null;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!reportKey || !stationId || !date) return;
    let live = true;
    getReport(stationId, date)
      .then((r) => {
        if (!live) return;
        setReport(r);
        setError(null);
      })
      .catch((err: Error) => live && setError(err.message))
      .finally(() => live && setLoadedKey(reportKey));
    return () => {
      live = false;
    };
  }, [reportKey, stationId, date]);
  const loading = loadedKey !== reportKey;

  // The pump in focus: the one asked for, else the first that needs review.
  const line = useMemo(() => {
    const lines = report?.pumpBreakdown ?? [];
    return lines.find((l) => l.pumpId === selected) ?? lines.find((l) => l.outcome === 'review') ?? lines[0] ?? null;
  }, [report, selected]);

  const shiftKey = stationId && date && line ? `${stationId}|${date}|${line.pumpId}|${report?.generatedAt}` : null;
  useEffect(() => {
    if (!shiftKey || !stationId || !date || !line) return;
    let live = true;
    getPumpShifts(stationId, date, line.pumpId)
      .then((data) => live && setShifts({ key: shiftKey, data, error: null }))
      .catch((err: Error) => live && setShifts({ key: shiftKey, data: null, error: err.message }));
    return () => {
      live = false;
    };
  }, [shiftKey, stationId, date, line]);
  const shiftData = shifts?.key === shiftKey ? shifts : null;
  // A day the station read its fuel by tank: one line per fuel, for review only (decisions are per pump).
  const tanks = report?.tank ?? [];
  const tankGap = tanks.reduce((sum, t) => sum + (t.difference ?? 0), 0);
  const tanksInReview = tanks.filter((t) => t.outcome === 'review').length;

  const pickDate = (d: string) => {
    setDate(d);
    setSelected(null);
    router.replace(`/reconciliation?date=${d}`);
  };

  const run = useCallback(
    async (what: 'generate' | 'review') => {
      if (!stationId || !date) return;
      setBusy(what);
      setActionError(null);
      try {
        setReport(what === 'generate' ? await generateReport(stationId, date) : await markReviewed(stationId, date));
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'That did not work. Try again.');
      } finally {
        setBusy(null);
      }
    },
    [stationId, date],
  );

  const confirmReview = () => {
    if (!report) return;
    if (report.unresolvedCount === 0) return void run('review');
    modal.confirm({
      title: 'Mark the day reviewed?',
      content: `${report.unresolvedCount} ${report.unresolvedCount === 1 ? 'line still has' : 'lines still have'} no decision. The audit log will say the day was signed off with ${report.unresolvedCount === 1 ? 'it' : 'them'} open.`,
      okText: 'Mark reviewed',
      cancelText: 'Go back',
      onOk: () => run('review'),
    });
  };

  const exportRows = (report?.pumpBreakdown ?? []).flatMap((l) => {
    const name = pointLabel(l.pumpNumber, l.productType, l);
    const fuels = lineMeters(l);
    return [
      {
        pump: `${name} · ${productSetName(pumpProducts(l))}`,
        // A pump read by index has an index per fuel, on the rows after its own.
        opening: fuels.length ? '' : (l.openingReading ?? ''),
        closing: fuels.length ? '' : (l.closingReading ?? ''),
        metered: l.meteredQuantity === null ? '' : fuels.length ? formatLitres(l.meteredQuantity) : formatMeter(l.meteredQuantity, l.unit),
        recorded: fuels.length ? formatLitres(l.quantity) : formatMeter(l.quantity, l.unit),
        variance: l.volumeDifference === null ? '' : fuels.length ? formatLitres(l.volumeDifference) : formatMeter(l.volumeDifference, l.unit),
        expected: l.expectedRevenue,
        difference: l.difference,
        status: l.outcome === 'review' ? 'Review' : l.outcome === 'matched' ? 'Matched' : 'Offline',
        decision: l.resolution
          ? `${l.resolution.decision === 'explained' ? 'Explained' : 'Flagged'}: ${l.resolution.note} (${l.resolution.decidedBy.name ?? ''})`
          : '',
      },
      ...fuels.map((m) => ({ m, gap: meterVariance(m) })).map(({ m, gap }) => ({
        pump: `${name} · ${productName(m.product)} index`,
        // Numbers, not text, so a spreadsheet can add and compare them.
        opening: m.opening ?? '',
        closing: m.closing ?? '',
        metered: m.metered === null ? '' : formatLitres(m.metered),
        recorded: formatLitres(m.sold),
        variance: gap === null ? '' : formatLitres(gap),
        expected: '',
        difference: '',
        status: movedText(m) ?? '',
        decision: '',
      })),
    ];
  });

  if (!stationId) {
    return (
      <PageHeader title="Reconciliation" description="Choose a station in the sidebar to see its reconciliation." />
    );
  }

  // Today's report is the day so far; the run at midnight closes it.
  const today = date === todayKigali();
  const description = (
    <>
      {currentStation?.name} · {date ? longDate(date) : '…'}
      {today ? ', so far' : ''}
      {report?.generatedAt ? ` · Last run ${lastRun(report.generatedAt)}` : ''}
    </>
  );

  return (
    <>
      <PageHeader
        title="Reconciliation"
        description={description}
        actions={
          <>
            <DatePicker
              aria-label="Day"
              value={date ? dayjs(date) : null}
              onChange={(v) => v && pickDate(v.format('YYYY-MM-DD'))}
              disabledDate={(d) => d.isAfter(dayjs(), 'day')}
              format="ddd D MMM YYYY"
              allowClear={false}
              prefix={<CalendarDays size={16} aria-hidden className="text-text-muted" />}
              suffix={<ChevronDown size={16} aria-hidden />}
              className="w-52.5"
            />
            <ExportButton
              data={exportRows}
              filename={`${currentStation?.name ?? 'station'}-reconciliation-${date ?? ''}`}
              columns={[
                { header: 'Pump', key: 'pump' },
                { header: 'Opening', key: 'opening' },
                { header: 'Closing', key: 'closing' },
                { header: 'Metered', key: 'metered' },
                { header: 'Recorded', key: 'recorded' },
                { header: 'Variance', key: 'variance' },
                { header: 'Expected (RWF)', key: 'expected' },
                { header: 'Difference (RWF)', key: 'difference' },
                { header: 'Status', key: 'status' },
                { header: 'Decision', key: 'decision' },
              ]}
            />
            {canDecide ? (
              <Button icon={RefreshCw} onClick={() => run('generate')} loading={busy === 'generate'} disabled={!date || busy === 'review'}>
                Reconcile now
              </Button>
            ) : null}
            {canDecide && report && !report.reviewedAt ? (
              <Button kind="primary" icon={CheckCheck} onClick={confirmReview} loading={busy === 'review'}>
                Mark day reviewed
              </Button>
            ) : null}
          </>
        }
      />

      {actionError ? <Banner tone="danger" title={actionError} /> : null}
      {report?.reviewedAt ? (
        <Banner
          tone="success"
          title={`Reviewed by ${report.reviewedBy?.name ?? 'a manager'} on ${whenFull(report.reviewedAt)}`}
        >
          If late sales or readings change the figures, the review is cleared and the day needs another look.
        </Banner>
      ) : null}

      {error && report === undefined ? (
        <Panel title="Reconciliation">
          <PanelError message="The report could not be loaded." onRetry={() => setNonce((n) => n + 1)} />
        </Panel>
      ) : loading && report === undefined ? (
        <PanelSkeleton rows={6} />
      ) : !report ? (
        <Panel title="No report for this day yet">
          <p className="m-0 text-14 text-text-secondary">
            Reports are built at midnight for the day that ended, and at midday for the day so far, for every station
            that sold anything.{' '}
            {canDecide
              ? 'Reconcile now builds this one.'
              : "The station's manager or a company admin can build this one now."}
          </p>
        </Panel>
      ) : (
        <>
          <section
            aria-label="Key figures"
            className={cx('grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4', loading && 'opacity-60')}
          >
            <KpiTile
              label="Expected revenue"
              icon={Gauge}
              prefix="RWF"
              value={num(report.expectedRevenue)}
              delta={{ text: expectedNote(report), direction: 'flat' }}
            />
            <KpiTile
              label="Recorded revenue"
              icon={Receipt}
              prefix="RWF"
              value={num(report.recordedRevenue)}
              delta={{
                text: `${num(report.totalTransactions)} sales${report.shiftCount !== null ? ` across ${report.shiftCount} ${report.shiftCount === 1 ? 'shift' : 'shifts'}` : ''}`,
                direction: 'flat',
              }}
            />
            <KpiTile
              label="Difference"
              icon={TriangleAlert}
              valueTone={report.difference < 0 ? 'danger' : undefined}
              prefix="RWF"
              value={`${report.difference < 0 ? '−' : report.difference > 0 ? '+' : ''}${num(Math.abs(report.difference))}`}
              delta={{
                text: report.expectedRevenue
                  ? `${Math.abs((report.difference / report.expectedRevenue) * 100).toFixed(2)}% of expected`
                  : 'Nothing expected',
                direction: report.difference < 0 ? 'down' : report.difference > 0 ? 'up' : 'flat',
                good: report.difference >= 0,
              }}
            />
            {tanks.length ? (
              // A day read by tank: the fuel's gap is the tanks', the meters having no readings.
              <KpiTile
                label="Tank difference"
                icon={Fuel}
                valueTone={tankGap < -0.05 && tanksInReview ? 'danger' : undefined}
                value={`${tankGap <= -0.05 ? '−' : tankGap >= 0.05 ? '+' : ''}${Math.abs(tankGap).toFixed(1)}`}
                suffix="L"
                delta={{
                  text: tanksInReview
                    ? `${tanksInReview} ${tanksInReview === 1 ? 'tank' : 'tanks'} to review`
                    : `${tanks.length} ${tanks.length === 1 ? 'tank' : 'tanks'} within tolerance`,
                  direction: 'flat',
                }}
              />
            ) : (
              <KpiTile
                label="Meter variance"
                icon={Fuel}
                // Two decimals on a day read by index, so the tile agrees with the pump rows under it.
                value={`${report.volumeDifference.liters < 0 ? '−' : report.volumeDifference.liters > 0 ? '+' : ''}${Math.abs(report.volumeDifference.liters).toFixed(readByIndex(report) ? 2 : 1)}`}
                suffix="L"
                delta={{
                  text: `Tolerance ±${report.tolerance} L per pump${report.volumeDifference.kwh ? ` · ${formatMeter(report.volumeDifference.kwh, 'KWH')}` : ''}`,
                  direction: 'flat',
                }}
              />
            )}
          </section>

          <Tabs
            className="[&_.ant-tabs-nav]:mb-6! [&_.ant-tabs-tab-active]:font-semibold"
            activeKey={tab}
            onChange={(k) => setTab(k as typeof tab)}
            items={[
              {
                key: 'pump',
                label: 'By pump',
                children: tanks.length ? (
                  <div className="flex flex-col gap-4">
                    <TankTable tanks={tanks} />
                    <PumpTable report={report} selected={line?.pumpId ?? null} onSelect={setSelected} />
                  </div>
                ) : (
                  <PumpTable report={report} selected={line?.pumpId ?? null} onSelect={setSelected} />
                ),
              },
              { key: 'attendant', label: 'By attendant', children: <AttendantTable report={report} /> },
              { key: 'payment', label: 'By payment', children: <PaymentTable report={report} /> },
            ]}
          />

          {/* The pump's shifts and the decision on it belong to the By pump view, as designed. */}
          {line && tab === 'pump' ? (
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
              <ShiftPanel
                line={line}
                data={shiftData?.data ?? null}
                loading={!shiftData}
                error={shiftData?.error ?? null}
                onRetry={() => setShifts(null)}
              />
              <ResolvePanel
                key={line.pumpId}
                line={line}
                decisions={report.decisions}
                shifts={shiftData?.data ?? null}
                canDecide={canDecide}
                onDecide={async (body) => {
                  await decide(stationId, report.date, { pump_id: line.pumpId, ...body });
                  setNonce((n) => n + 1);
                }}
              />
            </div>
          ) : null}
        </>
      )}

      {/* Charges that ended without a sale; shown even before the day's report is built. */}
      {date ? <ChargingSection stationId={stationId} date={date} canManage={canDecide} /> : null}
      {report ? (
        <p className="m-0 text-12 text-text-muted">
          Amounts are in RWF. A report day runs from midnight to midnight Kigali time. Reports are built at midnight for
          the day that ended and at midday for the day so far; Reconcile now builds one at any time.
        </p>
      ) : null}
    </>
  );
}
