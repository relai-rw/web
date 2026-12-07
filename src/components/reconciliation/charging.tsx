'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Panel } from '@/components/ui';
import { focusRing } from '@/components/ui/focus';
import { PanelError, PanelSkeleton, num } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { SessionPanel } from '@/components/chargers/sessions';
import {
  DAY_SESSION_LIMIT,
  energyPlace,
  energyReasons,
  getChargePoints,
  getDaySessions,
  getEnergyCheck,
  kigaliExact,
  kwhText,
  personName,
  sessionPlace,
  sessionWhen,
  signedKwh,
  unpaidByAttendant,
  waitedWords,
  type ChargingSession,
  type EnergyCheck,
  type EnergyFigures,
} from '@/components/chargers/data';
import { cx } from '@/lib/cx';
import { cellBase, head, right } from './views';

/*
 * The station's chargers on the page's report day: kWh delivered against kWh
 * sold, per connector; then the charges that ended without a sale, those
 * still waiting for payment and those marked not paid, per attendant. All
 * count the charges that started that day, midnight to midnight Kigali time. A
 * charge opens in its session view, where a manager can mark it not paid or
 * void it.
 */

/** Often enough for "Taken by" and "Waiting" to stay true while the page is open. */
const POLL_MS = 30_000;

const connectorButton = cx(
  'cursor-pointer rounded-badge border-0 bg-transparent p-0 text-left text-14 font-semibold whitespace-nowrap text-link hover:underline',
  focusRing,
);

const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const sumKwh = (list: ChargingSession[]) => Math.round(list.reduce((t, s) => t + s.kwh, 0) * 100) / 100;
const sumRwf = (list: ChargingSession[]) => list.reduce((t, s) => t + s.amount, 0);

/** The charge's place, as a button that opens its session view. */
function Opener({ s, onOpen }: { s: ChargingSession; onOpen: (s: ChargingSession) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(s)}
      aria-haspopup="dialog"
      aria-label={`Open the session on ${sessionPlace(s)}, started ${sessionWhen(s.started_at)}`}
      className={connectorButton}
    >
      {sessionPlace(s)}
    </button>
  );
}

function Body({
  sessions,
  error,
  onRetry,
  what,
  empty,
  children,
}: {
  sessions: ChargingSession[] | null;
  error: string | null;
  onRetry: () => void;
  what: string;
  empty: string;
  children: (sessions: ChargingSession[]) => ReactNode;
}) {
  if (error && !sessions) {
    return (
      <div className="p-5">
        <PanelError message={`${what} could not be loaded.`} onRetry={onRetry} />
      </div>
    );
  }
  if (!sessions) {
    return (
      <div className="p-5">
        <PanelSkeleton rows={3} />
      </div>
    );
  }
  if (sessions.length === 0) return <p className="m-0 px-5 py-8 text-center text-14 text-text-secondary">{empty}</p>;
  return (
    <>
      {children(sessions)}
      {sessions.length >= DAY_SESSION_LIMIT ? (
        <p className="m-0 border-t border-border px-5 py-3 text-13 text-text-secondary">{`Showing the latest ${DAY_SESSION_LIMIT} charges of the day.`}</p>
      ) : null}
    </>
  );
}

/** The difference, highlighted when it is not zero, and what explains it. */
function EnergyCells({ f, total = false }: { f: EnergyFigures; total?: boolean }) {
  const off = Math.round(f.difference_kwh * 100) !== 0;
  const reasons = energyReasons(f);
  const edge = total ? 'border-border-strong' : undefined;
  return (
    <>
      <td className={cx(cellBase, edge, right, 'font-mono text-13 whitespace-nowrap text-text', total && 'font-semibold')}>
        {kwhText(f.delivered_kwh)}
      </td>
      <td className={cx(cellBase, edge, right, 'font-mono text-13 whitespace-nowrap text-text', total && 'font-semibold')}>
        {kwhText(f.sold_kwh)}
      </td>
      <td
        className={cx(
          cellBase,
          edge,
          right,
          'font-mono text-13 font-semibold whitespace-nowrap',
          off ? 'bg-warning-tint text-warning' : 'text-text',
        )}
      >
        {signedKwh(f.difference_kwh)}
      </td>
      <td className={cx(cellBase, edge, 'text-13', reasons.length ? 'text-text-secondary' : 'text-text-muted')}>
        {reasons.length ? reasons.join(' · ') : '—'}
      </td>
    </>
  );
}

/**
 * The report day's kWh delivered by each connector against kWh sold, with
 * the difference highlighted when it is not zero and explained in words:
 * charges still waiting for payment, charges not paid, sales typed by hand.
 */
export function EnergyCheckPanel({ check, error, onRetry }: { check: EnergyCheck | null; error: string | null; onRetry: () => void }) {
  return (
    <Panel title="Chargers: delivered and sold" meta="Charges started this report day, midnight to midnight Kigali time · per connector" padded={false}>
      {error && !check ? (
        <div className="p-5">
          <PanelError message="Delivered and sold could not be loaded." onRetry={onRetry} />
        </div>
      ) : !check ? (
        <div className="p-5">
          <PanelSkeleton rows={3} />
        </div>
      ) : check.connectors.length === 0 ? (
        <p className="m-0 px-5 py-8 text-center text-14 text-text-secondary">No charge started and no charger sale was made this day.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-200 border-collapse">
              <caption className="sr-only">kWh delivered by the chargers and sold, per connector</caption>
              <thead className="bg-surface-muted">
                <tr>
                  <th scope="col" className={head}>
                    Connector
                  </th>
                  {['Delivered', 'Sold', 'Difference'].map((h) => (
                    <th key={h} scope="col" className={cx(head, right)}>
                      {h}
                    </th>
                  ))}
                  <th scope="col" className={head}>
                    Why
                  </th>
                </tr>
              </thead>
              <tbody>
                {check.connectors.map((c) => (
                  <tr key={c.pump_id}>
                    <th scope="row" className={cx(cellBase, 'text-left font-normal')}>
                      <span className="flex flex-col gap-0.5">
                        <span className="text-14 font-semibold whitespace-nowrap text-text">{energyPlace(c)}</span>
                        <span className="text-12 whitespace-nowrap text-text-muted">
                          {[
                            c.pump_number === null || c.connector_id === null ? null : `Number ${c.pump_number}`,
                            plural(c.sessions, 'charge', 'charges'),
                            plural(c.sales, 'sale', 'sales'),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    </th>
                    <EnergyCells f={c} />
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-surface-muted">
                  <th scope="row" className={cx(cellBase, 'border-border-strong text-left text-14 font-semibold text-text')}>
                    <span className="flex flex-col gap-0.5">
                      <span>Total</span>
                      <span className="text-12 font-normal whitespace-nowrap text-text-muted">
                        {`${plural(check.totals.sessions, 'charge', 'charges')} · ${plural(check.totals.sales, 'sale', 'sales')}`}
                      </span>
                    </span>
                  </th>
                  <EnergyCells f={check.totals} total />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="m-0 border-t border-border px-5 py-3 text-12 text-text-muted">
            Sold counts the sales that paid these charges, whenever they were paid, and sales typed by hand on a connector this day.
          </p>
        </>
      )}
    </Panel>
  );
}

/**
 * The day's charges still waiting for payment, longest wait first: the
 * connector, when it started and stopped, kWh and RWF, the attendant holding
 * it (or nobody), and how long it has waited since it stopped.
 */
export function AwaitingPaymentPanel({
  sessions,
  error,
  now,
  onRetry,
  onOpen,
}: {
  sessions: ChargingSession[] | null;
  error: string | null;
  now: number;
  onRetry: () => void;
  onOpen: (s: ChargingSession) => void;
}) {
  const stoppedAt = (s: ChargingSession) => Date.parse(s.stopped_at ?? s.started_at);
  return (
    <Panel title="Charges waiting for payment" meta="Started this report day, midnight to midnight Kigali time · longest wait first" padded={false}>
      <Body
        sessions={sessions}
        error={error}
        onRetry={onRetry}
        what="Charges waiting for payment"
        empty="No charge from this day is waiting for payment."
      >
        {(list) => {
          const rows = [...list].sort((a, b) => stoppedAt(a) - stoppedAt(b));
          return (
            <div className="overflow-x-auto">
              <table className="w-full min-w-200 border-collapse">
                <caption className="sr-only">Charges waiting for payment, longest wait first</caption>
                <thead className="bg-surface-muted">
                  <tr>
                    {['Connector', 'Started', 'Stopped'].map((h) => (
                      <th key={h} scope="col" className={head}>
                        {h}
                      </th>
                    ))}
                    {['Energy', 'Amount RWF'].map((h) => (
                      <th key={h} scope="col" className={cx(head, right)}>
                        {h}
                      </th>
                    ))}
                    {['Taken by', 'Waiting'].map((h) => (
                      <th key={h} scope="col" className={head}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <th scope="row" className={cx(cellBase, 'text-left font-normal')}>
                        <Opener s={s} onOpen={onOpen} />
                      </th>
                      <td className={cx(cellBase, 'font-mono text-13 whitespace-nowrap text-text-secondary')}>{sessionWhen(s.started_at)}</td>
                      <td className={cx(cellBase, 'font-mono text-13 whitespace-nowrap text-text-secondary')}>
                        {s.stopped_at ? sessionWhen(s.stopped_at) : '—'}
                      </td>
                      <td className={cx(cellBase, right, 'font-mono text-13 whitespace-nowrap text-text')}>{kwhText(s.kwh)}</td>
                      <td className={cx(cellBase, right, 'font-mono text-13 font-semibold text-text')}>{num(s.amount)}</td>
                      <td className={cx(cellBase, 'text-14 whitespace-nowrap')}>
                        {s.claimed_by ? (
                          <span className="text-text" title={s.claimed_at ? `Taken ${kigaliExact(s.claimed_at)}, Kigali time` : undefined}>
                            {personName(s.claimed_by, 'An attendant')}
                          </span>
                        ) : (
                          <span className="text-text-muted">Nobody</span>
                        )}
                      </td>
                      <td className={cx(cellBase, 'text-14 whitespace-nowrap text-text')}>
                        {s.stopped_at ? waitedWords(s.stopped_at, now) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-surface-muted">
                    <th scope="row" colSpan={3} className={cx(cellBase, 'border-border-strong text-left text-14 font-semibold text-text')}>
                      {`Total · ${plural(rows.length, 'charge', 'charges')}`}
                    </th>
                    <td className={cx(cellBase, 'border-border-strong', right, 'font-mono text-13 font-semibold whitespace-nowrap text-text')}>
                      {kwhText(sumKwh(rows))}
                    </td>
                    <td className={cx(cellBase, 'border-border-strong', right, 'font-mono text-13 font-semibold text-text')}>{num(sumRwf(rows))}</td>
                    <td colSpan={2} className={cx(cellBase, 'border-border-strong')} />
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        }}
      </Body>
    </Panel>
  );
}

/**
 * The day's charges marked not paid, per attendant (the one who held the
 * charge, or whoever marked it when nobody did), each with its reason and
 * amount, a total per attendant and one for the day.
 */
export function UnpaidChargesPanel({
  sessions,
  error,
  onRetry,
  onOpen,
}: {
  sessions: ChargingSession[] | null;
  error: string | null;
  onRetry: () => void;
  onOpen: (s: ChargingSession) => void;
}) {
  return (
    <Panel title="Charges not paid" meta="Started this report day, midnight to midnight Kigali time · by attendant, with the reason" padded={false}>
      <Body sessions={sessions} error={error} onRetry={onRetry} what="Charges not paid" empty="No charge from this day was marked not paid.">
        {(list) => (
          <div className="overflow-x-auto">
            <table className="w-full min-w-200 border-collapse">
              <caption className="sr-only">Charges not paid, by attendant</caption>
              <thead className="bg-surface-muted">
                <tr>
                  {['Connector', 'Started'].map((h) => (
                    <th key={h} scope="col" className={head}>
                      {h}
                    </th>
                  ))}
                  {['Energy', 'Amount RWF'].map((h) => (
                    <th key={h} scope="col" className={cx(head, right)}>
                      {h}
                    </th>
                  ))}
                  {['Reason', 'Marked by'].map((h) => (
                    <th key={h} scope="col" className={head}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              {unpaidByAttendant(list).map((g) => (
                <tbody key={g.key}>
                  <tr className="bg-surface-muted">
                    <th scope="rowgroup" colSpan={2} className={cx(cellBase, 'text-left text-14 font-semibold text-text')}>
                      {`${personName(g.person, 'No attendant')} · ${plural(g.sessions.length, 'charge', 'charges')}`}
                    </th>
                    <td className={cx(cellBase, right, 'font-mono text-13 font-semibold whitespace-nowrap text-text')}>{kwhText(g.kwh)}</td>
                    <td className={cx(cellBase, right, 'font-mono text-13 font-semibold text-danger')}>{num(g.amount)}</td>
                    <td colSpan={2} className={cellBase} />
                  </tr>
                  {g.sessions.map((s) => (
                    <tr key={s.id}>
                      <th scope="row" className={cx(cellBase, 'text-left font-normal')}>
                        <Opener s={s} onOpen={onOpen} />
                      </th>
                      <td className={cx(cellBase, 'font-mono text-13 whitespace-nowrap text-text-secondary')}>{sessionWhen(s.started_at)}</td>
                      <td className={cx(cellBase, right, 'font-mono text-13 whitespace-nowrap text-text')}>{kwhText(s.kwh)}</td>
                      <td className={cx(cellBase, right, 'font-mono text-13 text-text')}>{num(s.amount)}</td>
                      <td className={cx(cellBase, 'max-w-80 text-14 break-words text-text')}>{s.unpaid_reason?.trim() || '—'}</td>
                      <td className={cx(cellBase, 'text-14 whitespace-nowrap text-text')}>
                        <span className="flex flex-col gap-0.5">
                          <span>{personName(s.resolved_by ?? s.claimed_by)}</span>
                          {s.resolved_at ? <span className="font-mono text-12 text-text-muted">{sessionWhen(s.resolved_at)}</span> : null}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
              <tfoot>
                <tr className="bg-surface-muted">
                  <th scope="row" colSpan={2} className={cx(cellBase, 'border-border-strong text-left text-14 font-semibold text-text')}>
                    {`Total not paid · ${plural(list.length, 'charge', 'charges')}`}
                  </th>
                  <td className={cx(cellBase, 'border-border-strong', right, 'font-mono text-13 font-semibold whitespace-nowrap text-text')}>
                    {kwhText(sumKwh(list))}
                  </td>
                  <td className={cx(cellBase, 'border-border-strong', right, 'font-mono text-13 font-semibold text-danger')}>{num(sumRwf(list))}</td>
                  <td colSpan={2} className={cx(cellBase, 'border-border-strong')} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Body>
    </Panel>
  );
}

/**
 * The reconciliation day at the station's chargers: delivered against sold,
 * and the charges that ended without a sale. Shown only at a station with
 * chargers connected to Relai (or with such charges), so a fuel station's page
 * stays as it was; delivered against sold only where there are chargers.
 * Refreshed every 30 seconds.
 */
export function ChargingSection({ stationId, date, canManage }: { stationId: string; date: string; canManage: boolean }) {
  const key = `${stationId}|${date}`;
  const awaiting = usePolled(key, () => getDaySessions(stationId, 'awaiting_payment', date), POLL_MS);
  const unpaid = usePolled(key, () => getDaySessions(stationId, 'unpaid', date), POLL_MS);
  const chargers = usePolled(stationId, () => getChargePoints(stationId), null);
  const hasChargers = (chargers.data ?? []).some((c) => c.station_id === stationId);
  const energy = usePolled(hasChargers ? key : null, () => getEnergyCheck(stationId, date), POLL_MS);
  const [opened, setOpened] = useState<ChargingSession | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const hasCharges = Boolean(awaiting.data?.length || unpaid.data?.length);
  if (!hasChargers && !hasCharges && !opened) return null;

  // The lists' copy is the fresher one while the session view is open.
  const shown = opened
    ? (awaiting.data?.find((s) => s.id === opened.id) ?? unpaid.data?.find((s) => s.id === opened.id) ?? opened)
    : null;
  const reload = () => {
    awaiting.reload();
    unpaid.reload();
    energy.reload();
  };

  return (
    <>
      {hasChargers ? <EnergyCheckPanel check={energy.data} error={energy.error} onRetry={energy.reload} /> : null}
      <AwaitingPaymentPanel sessions={awaiting.data} error={awaiting.error} now={now} onRetry={awaiting.reload} onOpen={setOpened} />
      <UnpaidChargesPanel sessions={unpaid.data} error={unpaid.error} onRetry={unpaid.reload} onOpen={setOpened} />
      {shown ? (
        <SessionPanel key={shown.id} session={shown} canManage={canManage} onClose={() => setOpened(null)} onChanged={reload} />
      ) : null}
    </>
  );
}
