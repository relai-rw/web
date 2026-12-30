'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Segmented } from 'antd';
import { CirclePause, MessageSquareWarning, PlugZap, Plus } from 'lucide-react';
import { Banner, Button, PageHeader, Panel, Toggle } from '@/components/ui';
import { PanelError } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { getMeters, getPoints, type Point } from '@/components/pumps/data';
import { getCurrent } from '@/components/prices/data';
import { getIssues, openText } from '@/components/issues/data';
import { pointLabel, pumpProducts } from '@/lib/product-types';
import { IDLE_POLL_MS, SAFETY_POLL_MS, byName, getChargePoints, groupConnectors, type ChargerGroup } from '@/components/chargers/data';
import { useDismissed } from '@/lib/dismissed';
import { useLive } from '@/lib/live';
import { STOCK_TOPICS, getTank, restockTitle, stockName } from '@/components/stock/data';
import { AddChargerPanel, ChargerCard, ChargerPanel } from '@/components/chargers/views';
import {
  AddPointModal,
  EndMaintenanceModal,
  MaintenanceBanners,
  MaintenanceLogDrawer,
  PointCard,
  PumpReportDrawer,
  SetIndexModal,
  StartMaintenanceModal,
  pumpMeters,
} from '@/components/pumps/views';
import { useAuthStore } from '@/store/auth-store';
import { useStationStore } from '@/store/station-store';

type Show = 'all' | 'pump' | 'charger';
/** A card on the page: a pump or a charger set up by hand, or an OCPP charger with its connectors. */
type Card = { kind: 'point'; point: Point } | { kind: 'ocpp'; group: ChargerGroup };

export default function PumpsPage() {
  const { currentStation } = useStationStore();
  const role = useAuthStore((s) => s.user?.role);
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const canAdd = canManage || role === 'SUPERADMIN';
  const stationId = currentStation?.id ?? null;

  const router = useRouter();
  const points = usePolled(stationId, () => getPoints(stationId!), 30_000);
  // Chargers connected over OCPP change by the second: loaded again the moment the API says so,
  // and every 30 seconds besides; every 5 while live updates are down.
  const live = useLive(stationId);
  const chargePoints = usePolled(stationId, () => getChargePoints(stationId!), live.on ? SAFETY_POLL_MS : IDLE_POLL_MS, live.nudge);
  // The fuel tanks: every pump of a fuel shows the litres left in its tank, so the cards show the tank, not a
  // reading per pump. They change with each sale, so they load again when the API says stock changed.
  const stockLive = useLive(stationId, STOCK_TOPICS);
  const tank = usePolled(stationId, () => getTank(stationId!), stockLive.on ? SAFETY_POLL_MS : 15_000, stockLive.nudge);
  const tanks = tank.data?.station_id === stationId ? tank.data.products : null;
  const restocks = (tanks ?? []).filter((t) => t.restock);
  // Each fuel pump's index per fuel: where its last shift closed, or what a manager set. It moves when a
  // shift starts or ends, so a slow poll is enough; an API from before indexes has none and the cards show none.
  const meter = usePolled(stationId, () => getMeters(stationId!).then((rows) => ({ stationId, rows })), 60_000);
  const meters = meter.data?.stationId === stationId && Array.isArray(meter.data.rows) ? meter.data.rows : null;
  // What attendants reported and nobody has resolved, so a broken pump is seen here too.
  const issues = usePolled(stationId, () => getIssues(stationId!, 'active', 50), 60_000);
  const reported = (issues.data?.data ?? []).filter((i) => i.stationId === stationId);
  // A dual pump's live row prices only its first fuel; the other comes from the station's prices.
  const dual = (points.data ?? []).some((p) => pumpProducts(p).length > 1);
  const current = usePolled(dual ? stationId : null, () => getCurrent(stationId!), 60_000);
  const prices = current.data
    ? Object.fromEntries(Object.entries(current.data.prices ?? {}).map(([k, r]) => [k, r?.price_per_unit ?? null]))
    : undefined;
  const [show, setShow] = useState<Show>('all');
  const [now, setNow] = useState(() => Date.now());
  const [adding, setAdding] = useState(false);
  const [starting, setStarting] = useState<Point | null>(null);
  const [ending, setEnding] = useState<Point | null>(null);
  const [indexing, setIndexing] = useState<Point | null>(null);
  const [report, setReport] = useState<Point | null>(null);
  const [log, setLog] = useState(false);
  const [addingCharger, setAddingCharger] = useState(false);
  const [openCharger, setOpenCharger] = useState<string | null>(null);
  const [showRetired, setShowRetired] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Closed banners: the maintenance and reports ones until their news changes, in
  // this browser; a "could not be loaded" one until a newer status has loaded.
  const { isDismissed, dismiss } = useDismissed();
  const reportKeys = reported.map((i) => `report:${i.id}`);
  const reportsShown = reportKeys.some((k) => !isDismissed(k));
  const [staleClosed, setStaleClosed] = useState<{ points?: number | null; chargers?: number | null }>({});
  const pointsStale = Boolean(points.error && points.data) && staleClosed.points !== points.updatedAt;
  const chargersStale = Boolean(chargePoints.error && points.data) && staleClosed.chargers !== chargePoints.updatedAt;

  useEffect(() => {
    // Often enough for "Last seen 2 min ago" to stay true.
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  const all = [...(points.data ?? [])].sort(
    (a, b) => Number(a.kind === 'charger') - Number(b.kind === 'charger') || a.pump_number - b.pump_number,
  );
  // While the next station loads, the last answer stays; chargers that no longer belong are left out.
  const stationChargers = (chargePoints.data ?? []).filter((c) => c.station_id === stationId).sort(byName);
  // A connector of an OCPP charger shows inside its charger's card, not as a card of its own.
  const grouped = groupConnectors(all, stationChargers);
  const pumps = grouped.points.filter((p) => p.kind === 'pump');
  const handChargers = grouped.points.filter((p) => p.kind === 'charger');
  const activeChargers = grouped.chargers.filter((g) => g.charger.status === 'active');
  const retiredCount = grouped.chargers.length - activeChargers.length;
  const ocpp = showRetired ? grouped.chargers : activeChargers;
  const chargerCount = handChargers.length + activeChargers.length;
  const asCards = (list: Point[]): Card[] => list.map((point) => ({ kind: 'point', point }));
  const ocppCards: Card[] = ocpp.map((group) => ({ kind: 'ocpp', group }));
  const shown: Card[] =
    show === 'pump'
      ? asCards(pumps)
      : show === 'charger'
        ? [...asCards(handChargers), ...ocppCards]
        : [...asCards(pumps), ...asCards(handChargers), ...ocppCards];
  const total = pumps.length + chargerCount;
  // Wait for both, so a connector does not show on its own and then jump into its charger.
  const loading = !points.data || (!chargePoints.data && !chargePoints.error);
  const opened = stationChargers.find((c) => c.id === openCharger) ?? null;
  const openedRows = grouped.chargers.find((g) => g.charger.id === openCharger)?.rows ?? new Map<string, Point>();
  const done = () => {
    setAdding(false);
    setStarting(null);
    setEnding(null);
    points.reload();
  };
  const reloadChargers = () => {
    points.reload();
    chargePoints.reload();
  };

  if (!stationId) {
    return (
      <PageHeader
        title="Pumps and chargers"
        description="Choose a station in the sidebar to see its pumps and chargers."
      />
    );
  }

  return (
    <>
      <PageHeader
        title="Pumps and chargers"
        description={`${currentStation?.name} · ${pumps.length} ${pumps.length === 1 ? 'pump' : 'pumps'} and ${chargerCount} ${chargerCount === 1 ? 'charger' : 'chargers'} · live status`}
        actions={
          <>
            <Segmented<Show>
              aria-label="Show"
              value={show}
              onChange={setShow}
              options={[
                { value: 'all', label: `All ${total}` },
                { value: 'pump', label: `Pumps ${pumps.length}` },
                { value: 'charger', label: `Chargers ${chargerCount}` },
              ]}
            />
            {canManage ? (
              <Button icon={PlugZap} onClick={() => setAddingCharger(true)}>
                Connect a charger
              </Button>
            ) : null}
            {canAdd ? (
              <Button kind="primary" icon={Plus} onClick={() => setAdding(true)}>
                Add a pump
              </Button>
            ) : null}
          </>
        }
      />

      {notice ? <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} /> : null}
      <MaintenanceBanners
        points={all}
        now={now}
        onLog={() => setLog(true)}
        isDismissed={isDismissed}
        onDismiss={dismiss}
        labelFor={(p) => {
          const cp = stationChargers.find((c) => c.id === p.charge_point_id);
          return cp && p.ocpp_connector_id ? `${cp.name} · connector ${p.ocpp_connector_id}` : null;
        }}
      />
      {reportsShown ? (
        <Banner
          tone="info"
          icon={MessageSquareWarning}
          title={`${openText(reported.length)} from attendants`}
          action={{ label: 'See issues', onClick: () => router.push('/issues') }}
          onDismiss={() => dismiss(...reportKeys)}
        >
          {reported
            .slice(0, 3)
            .map((i) => `${i.placeLabel}: ${i.categoryLabel.toLowerCase()}`)
            .join('; ')}
          {reported.length > 3 ? `; and ${reported.length - 3} more` : ''}.
        </Banner>
      ) : null}
      {restocks.map((t) => (
        <Banner
          key={`restock:${t.product}`}
          tone={t.restock!.status === 'paused' ? 'warning' : 'info'}
          icon={CirclePause}
          title={restockTitle(t.product, t.restock!, now)}
          action={{ label: 'Open stock', onClick: () => router.push('/stock') }}
        >
          {t.restock!.status === 'paused'
            ? `Attendants cannot record ${stockName(t.product).toLowerCase()} sales until the delivery is recorded and the tank is read again.`
            : 'Waiting for the new reading from an attendant. Sales start again once it is recorded.'}
        </Banner>
      ))}
      {pointsStale ? (
        <Banner
          tone="warning"
          title="Showing the last status received; the latest could not be loaded."
          onDismiss={() => setStaleClosed((s) => ({ ...s, points: points.updatedAt }))}
        />
      ) : null}
      {chargersStale ? (
        <Banner
          tone="warning"
          onDismiss={() => setStaleClosed((s) => ({ ...s, chargers: chargePoints.updatedAt }))}
          title={
            chargePoints.data
              ? 'Showing the last charger status received; the latest could not be loaded.'
              : 'Charger status could not be loaded.'
          }
        >
          {chargePoints.data ? null : 'Connectors of connected chargers show on their own below until it loads. It is tried again every 5 seconds.'}
        </Banner>
      ) : null}

      {points.error && !points.data ? (
        <Panel title="Pumps and chargers">
          <PanelError message="Pumps and chargers could not be loaded." onRetry={points.reload} />
        </Panel>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div
              key={i}
              className="h-67.5 animate-pulse rounded-card border border-border bg-surface motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <Panel title={total ? 'Nothing to show' : 'No pumps or chargers yet'}>
          <p className="m-0 text-14 text-text-secondary">
            {total
              ? `This station has no ${show === 'pump' ? 'pumps' : 'chargers'}.`
              : 'Add the station’s pumps and chargers so attendants can record sales on them.'}
          </p>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) =>
            c.kind === 'point' ? (
              <PointCard
                key={c.point.id}
                point={c.point}
                now={now}
                prices={prices}
                tanks={tanks}
                meters={meters}
                onSetIndex={() => setIndexing(c.point)}
                canManage={canManage}
                onReport={() => setReport(c.point)}
                onStart={() => setStarting(c.point)}
                onEnd={() => setEnding(c.point)}
                onLog={() => setLog(true)}
              />
            ) : (
              <ChargerCard
                key={c.group.charger.id}
                group={c.group}
                now={now}
                canManage={canManage}
                onOpen={() => setOpenCharger(c.group.charger.id)}
                onReport={setReport}
                onStart={setStarting}
                onEnd={setEnding}
                onLog={() => setLog(true)}
              />
            ),
          )}
        </div>
      )}
      {retiredCount && show !== 'pump' ? (
        <Toggle
          label={`Show retired chargers (${retiredCount})`}
          checked={showRetired}
          onChange={setShowRetired}
          className="self-start"
        />
      ) : null}
      <p className="m-0 text-12 text-text-muted">
        Status comes from what is recorded: in use or charging means a sale in the last 10 minutes during an open shift.
        A charger connected to Relai reports its own status, every few seconds.{' '}
        {tanks
          ? 'Tank is the litres left in the station’s tank for that fuel, shared by all its pumps: it goes down with each sale. Totaliser is the last meter reading entered for a charger.'
          : 'Totaliser is the last meter reading an attendant entered.'}
        {meters
          ? ' Index is the pump’s running total of litres for each fuel. Attendants read it when a shift starts and ends, and the next shift opens from it.'
          : ''}
      </p>

      <AddPointModal
        stationId={stationId}
        open={adding}
        onClose={() => setAdding(false)}
        onDone={done}
        onConnectCharger={
          canManage
            ? () => {
                setAdding(false);
                setAddingCharger(true);
              }
            : undefined
        }
      />
      <StartMaintenanceModal point={starting} onClose={() => setStarting(null)} onDone={done} />
      <EndMaintenanceModal point={ending} onClose={() => setEnding(null)} onDone={done} />
      {indexing ? (
        <SetIndexModal
          key={indexing.id}
          point={indexing}
          meters={pumpMeters(indexing, meters) ?? []}
          onClose={() => setIndexing(null)}
          onDone={() => {
            const label = pointLabel(indexing.pump_number, indexing.product_type, indexing);
            setIndexing(null);
            setNotice(`The index of ${label} is set. The next shift opens from it.`);
            meter.reload();
          }}
        />
      ) : null}
      <MaintenanceLogDrawer stationId={stationId} open={log} onClose={() => setLog(false)} />
      <PumpReportDrawer point={report} onClose={() => setReport(null)} />
      {addingCharger ? (
        <AddChargerPanel
          stationId={stationId}
          points={all}
          defaultName={`Charger ${activeChargers.length + 1}`}
          onClose={() => setAddingCharger(false)}
          onCreated={reloadChargers}
        />
      ) : null}
      {opened ? (
        <ChargerPanel
          key={opened.id}
          charger={opened}
          rows={openedRows}
          now={now}
          canManage={canManage}
          onClose={() => setOpenCharger(null)}
          onChanged={reloadChargers}
          onRetired={(c) => {
            setOpenCharger(null);
            setNotice(`${c.name} is retired. It can no longer connect.`);
            reloadChargers();
          }}
        />
      ) : null}
    </>
  );
}
