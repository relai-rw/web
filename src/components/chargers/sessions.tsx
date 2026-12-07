'use client';

import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { Input } from 'antd';
import { Area, AreaChart, CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import { ArrowRight, Ban, CircleX, ClockExclamationPoint, HandCoins, UserRound } from 'lucide-react';
import { Banner, Button, SidePanel, StatusChip, focusRing } from '@/components/ui';
import { PanelError, PanelSkeleton } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { cx } from '@/lib/cx';
import { useLive } from '@/lib/live';
import {
  REASON_MAX,
  SESSION_LIMIT,
  canMarkUnpaid,
  canVoid,
  chartPoints,
  chartSummary,
  checkReason,
  durationWords,
  ebmLook,
  elapsedText,
  finishedText,
  getSession,
  getSessions,
  kigaliClock,
  kigaliExact,
  kwText,
  kwhText,
  liveFigures,
  startedWithText,
  voltText,
  ampText,
  markUnpaid,
  paymentFacts,
  pricePerKwh,
  rwfText,
  saleHref,
  sessionNote,
  sessionPollMs,
  sessionStatusOf,
  sessionViewPollMs,
  OPEN_POLL_MS,
  sessionWhen,
  stopReasonText,
  takenByText,
  thinRows,
  voidSession,
  type ChargePoint,
  type ChargingSession,
  type ChartPoint,
  type Figure,
  type SessionDetail,
  type SessionSale,
} from './data';

/*
 * Charging sessions: what each connector is charging now, a charger's latest
 * sessions, and one session in full, with a chart of its meter readings, who
 * took the payment and how the charge ended. Attendants take the payment in
 * the app; here a station manager or company admin can mark a charge not paid
 * or void it.
 */

const overline = 'font-mono text-10 font-medium tracking-p80 text-text-muted uppercase';
const linkButton = cx(
  'inline-flex cursor-pointer items-center gap-1 rounded-badge border-0 bg-transparent p-0 text-left text-13 font-medium text-link hover:underline',
  focusRing,
);

/** Now, once a second while `on`, so an elapsed time counts up between polls. */
function useClock(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

/** A figure that reads badly aloud ("1:42") is shown as it is and spoken in words. */
function FigureValue({ f }: { f: Figure }) {
  if (!f.spoken) return <>{f.value}</>;
  return (
    <>
      <span aria-hidden>{f.value}</span>
      <span className="sr-only">{f.spoken}</span>
    </>
  );
}

/** "1:42" from the start to the stop, counting up each second while still charging. */
function Elapsed({ start, stop }: { start: string; stop: string | null }) {
  const now = useClock(!stop);
  return <FigureValue f={{ label: '', value: elapsedText(start, stop, now), spoken: durationWords(start, stop, now) }} />;
}

/* ------------------------------------------------------- On a connector */

/**
 * A connector's open session: while it charges, the energy, money and power so
 * far, the battery when reported and the time charging (counting up between
 * polls); once finished, a badge with the amount to collect.
 */
export function SessionNow({ session }: { session: ChargingSession | null | undefined }) {
  const charging = session?.status === 'charging';
  const now = useClock(charging);
  if (!session) return null;
  const taken = takenByText(session);
  if (charging) {
    return (
      <div className="flex flex-col gap-1">
        <dl role="group" aria-label="This charge so far" className="m-0 grid grid-cols-3 gap-x-3 gap-y-2 rounded-control bg-surface-muted p-3">
          {liveFigures(session, now).map((f) => (
            <div key={f.label} className="flex min-w-0 flex-col gap-0.5">
              <dt className={overline}>{f.label}</dt>
              <dd className="m-0 truncate text-14 font-semibold text-text tabular-nums">
                <FigureValue f={f} />
              </dd>
            </div>
          ))}
        </dl>
        {taken ? <TakenBy text={taken} /> : null}
      </div>
    );
  }
  if (session.status === 'awaiting_payment') {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusChip tone="warning" icon={HandCoins}>
          {finishedText(session)}
        </StatusChip>
        <span className="text-12 text-text-secondary tabular-nums">{kwhText(session.kwh)}</span>
        {taken ? <TakenBy text={taken} /> : null}
      </div>
    );
  }
  return null;
}

/** "Taken by Aline Uwase": the attendant who holds an open charge. */
function TakenBy({ text }: { text: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1 text-12 text-text-secondary">
      <UserRound size={12} aria-hidden className="shrink-0" />
      <span className="truncate">{text}</span>
    </span>
  );
}

/* ------------------------------------------------------- A charger's sessions */

const th = 'border-b border-border py-2 pr-3 text-left type-overline text-11 font-medium whitespace-nowrap text-text-muted last:pr-0';
const td = 'border-b border-border py-2.5 pr-3 align-top text-13 text-text last:pr-0';

/**
 * A charger's latest 50 sessions, newest first, each with who holds it or how
 * it ended. Refreshed the moment the API says the station's chargers changed,
 * and every 30 seconds besides; without live updates, every 3 seconds while
 * one of its connectors has a charge open, every 5 otherwise. A session opens
 * in a panel of its own, where a manager (`canManage`) can mark it not paid or
 * void it.
 */
export function SessionsSection({ charger, canManage = false }: { charger: ChargePoint; canManage?: boolean }) {
  const [opened, setOpened] = useState<ChargingSession | null>(null);
  const live = useLive(charger.station_id);
  const every = sessionPollMs([charger], live.on);
  const list = usePolled(`${charger.station_id}:${charger.id}`, () => getSessions(charger.station_id, charger.id), every, live.nudge);
  // The list's copy is the fresher one while the panel is open.
  const shown = opened ? (list.data?.find((s) => s.id === opened.id) ?? opened) : null;

  return (
    <section aria-labelledby="charger-sessions" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id="charger-sessions" className="m-0 text-15 font-semibold text-text">
          Sessions
        </h3>
        <span className="text-12 text-text-muted">{`Latest ${SESSION_LIMIT} · Kigali time · ${live.on ? 'updates live' : `refreshes every ${every / 1000} seconds`}`}</span>
      </div>
      {list.error && !list.data ? (
        <PanelError message="Sessions could not be loaded." onRetry={list.reload} />
      ) : !list.data ? (
        <PanelSkeleton rows={3} />
      ) : list.data.length === 0 ? (
        <p className="m-0 text-14 text-text-secondary">No charging sessions yet. They show here once a car charges.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <caption className="sr-only">{`Charging sessions on ${charger.name}, newest first`}</caption>
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Started
                </th>
                <th scope="col" className={th}>
                  Connector
                </th>
                <th scope="col" className={cx(th, 'text-right')}>
                  Energy
                </th>
                <th scope="col" className={cx(th, 'text-right')}>
                  Amount
                </th>
                <th scope="col" className={th}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((s) => {
                const st = sessionStatusOf(s.status);
                const note = sessionNote(s);
                return (
                  <tr key={s.id}>
                    <th scope="row" className={cx(td, 'font-normal')}>
                      <span className="flex flex-col items-start gap-1">
                        <button
                          type="button"
                          onClick={() => setOpened(s)}
                          aria-haspopup="dialog"
                          aria-label={`Open session started ${sessionWhen(s.started_at)}`}
                          className={linkButton}
                        >
                          {sessionWhen(s.started_at)}
                        </button>
                        {s.received_late ? (
                          <span className="inline-flex items-center gap-1 text-12 text-text-muted">
                            <ClockExclamationPoint size={12} aria-hidden className="shrink-0" />
                            Received late
                          </span>
                        ) : null}
                      </span>
                    </th>
                    <td className={td}>{s.connector_id}</td>
                    <td className={cx(td, 'text-right whitespace-nowrap tabular-nums')}>{kwhText(s.kwh)}</td>
                    <td className={cx(td, 'text-right whitespace-nowrap tabular-nums')}>{rwfText(s.amount)}</td>
                    <td className={td}>
                      <span className="flex flex-col items-start gap-1">
                        <StatusChip tone={st.tone} icon={st.icon}>
                          {st.label}
                        </StatusChip>
                        {note ? (
                          <span title={note} className="max-w-60 truncate text-12 text-text-secondary">
                            {note}
                          </span>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {list.error && list.data ? (
        <p className="m-0 text-12 text-text-muted">Showing the last sessions received; the latest could not be loaded.</p>
      ) : null}
      {shown ? (
        <SessionPanel key={shown.id} session={shown} canManage={canManage} onClose={() => setOpened(null)} onChanged={list.reload} />
      ) : null}
    </section>
  );
}

/* ---------------------------------------------------------------- One session */

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-0.5', wide && 'col-span-full')}>
      <dt className="type-overline text-11 font-medium text-text-muted">{label}</dt>
      <dd className="m-0 text-14 break-words text-text">{children}</dd>
    </div>
  );
}

/**
 * Who holds the charge and how it ended: taken by whom and when, then the sale
 * with its EBM receipt and a way to open it, or who marked it not paid or
 * voided it, when and why.
 */
function PaymentSection({ s, onOpenSale }: { s: ChargingSession; onOpenSale?: (sale: SessionSale) => void }) {
  const facts = paymentFacts(s);
  const ebm = s.status === 'paid' && s.sale?.ebm_status ? ebmLook(s.sale.ebm_status) : null;
  const sale = s.status === 'paid' ? s.sale : null;
  return (
    <section aria-labelledby="session-payment" className="flex flex-col gap-3">
      <h3 id="session-payment" className="m-0 text-15 font-semibold text-text">
        Payment
      </h3>
      {facts.length || ebm ? (
        <dl className="m-0 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {facts.map((f) => (
            <Fact key={f.label} label={f.label} wide={f.wide}>
              {f.value}
            </Fact>
          ))}
          {ebm ? (
            <Fact label="EBM receipt">
              <StatusChip tone={ebm.tone}>{ebm.label}</StatusChip>
            </Fact>
          ) : null}
        </dl>
      ) : null}
      {s.status === 'awaiting_payment' && !s.claimed_by ? (
        <p className="m-0 text-13 text-text-secondary">Any attendant on shift at the station can take the payment in the app.</p>
      ) : null}
      {s.status === 'paid' && !sale ? <p className="m-0 text-13 text-text-secondary">Paid with a sale.</p> : null}
      {sale ? (
        onOpenSale ? (
          <button type="button" onClick={() => onOpenSale(sale)} className={cx(linkButton, 'self-start')}>
            Open the sale <ArrowRight size={14} aria-hidden />
          </button>
        ) : (
          <Link href={saleHref(sale)} className={cx(linkButton, 'self-start no-underline')}>
            Open the sale in Transactions <ArrowRight size={14} aria-hidden />
          </Link>
        )
      ) : null}
    </section>
  );
}

type Closing = 'unpaid' | 'void';

const CLOSING: Record<Closing, { title: string; label: string; hint: string; confirm: string; done: string }> = {
  unpaid: {
    title: 'Mark this charge not paid?',
    label: 'Why was it not paid?',
    hint: 'At least 5 characters, such as “The driver left without paying.” It shows in reconciliation.',
    confirm: 'Mark not paid',
    done: 'Marked not paid.',
  },
  void: {
    title: 'Void this charge?',
    label: 'Why void it?',
    hint: 'At least 5 characters, such as “Test charge.” Nobody pays for a voided charge, and it stays on record.',
    confirm: 'Void charge',
    done: 'The charge is voided.',
  },
};

/**
 * For a station manager or company admin: mark a charge waiting for payment
 * not paid, or void a test charge, a 0 kWh charge or one the charger never
 * stopped, each with a reason. Not shown for a paid charge, which is undone
 * through its sale. The API's refusal is shown as it gives it.
 */
function CloseCharge({ s, onDone }: { s: ChargingSession; onDone: (next: ChargingSession, message: string) => void }) {
  const [mode, setMode] = useState<Closing | null>(null);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const unpaid = canMarkUnpaid(s);
  const voidable = canVoid(s);
  if (!unpaid && !voidable) return null;

  const open = (next: Closing | null) => {
    setMode(next);
    setReason('');
    setProblem(null);
    setFailure(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!mode) return;
    const p = checkReason(reason);
    setProblem(p);
    if (p) return;
    setFailure(null);
    setBusy(true);
    try {
      const next = mode === 'void' ? await voidSession(s.id, reason) : await markUnpaid(s.id, reason);
      const done = CLOSING[mode].done;
      open(null);
      onDone(next, done);
    } catch (err) {
      setFailure(err instanceof Error && err.message ? err.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const words = mode ? CLOSING[mode] : null;
  return (
    <section aria-labelledby="session-close" className="flex flex-col gap-3 border-t border-border pt-5">
      <h3 id="session-close" className="m-0 text-15 font-semibold text-text">
        Close without payment
      </h3>
      <p className="m-0 text-13 leading-[1.5] text-text-secondary">
        {unpaid ? 'Mark it not paid when the driver left without paying. ' : ''}
        Void it only for a test charge, a charge with 0 kWh, or a charge the charger never stopped.
      </p>
      {words ? (
        <form
          onSubmit={submit}
          noValidate
          aria-labelledby={`${id}-title`}
          className="flex flex-col gap-3 rounded-control border border-border bg-surface-muted p-4"
        >
          <p id={`${id}-title`} className="m-0 text-14 font-semibold text-text">
            {words.title}
          </p>
          {failure ? <Banner tone="danger" title={failure} /> : null}
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-reason`} className="text-13 font-medium text-text-secondary">
              {words.label}
            </label>
            <Input.TextArea
              id={`${id}-reason`}
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              autoSize={{ minRows: 2, maxRows: 5 }}
              maxLength={REASON_MAX}
              status={problem ? 'error' : undefined}
              aria-invalid={problem ? true : undefined}
              aria-describedby={`${id}-note`}
            />
            <p id={`${id}-note`} className={cx('m-0 text-12', problem ? 'text-danger' : 'text-text-muted')}>
              {problem ?? words.hint}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button kind="danger" htmlType="submit" icon={mode === 'void' ? Ban : CircleX} loading={busy}>
              {words.confirm}
            </Button>
            <Button kind="ghost" onClick={() => open(null)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {unpaid ? (
            <Button icon={CircleX} onClick={() => open('unpaid')}>
              Mark not paid
            </Button>
          ) : null}
          <Button icon={Ban} onClick={() => open('void')}>
            Void
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * One session in full: when it started and stopped and why, the price, kWh
 * and RWF, who took the payment and how it ended, and a chart of its meter
 * readings. While it charges or waits for payment it updates live (every 3
 * seconds while live updates are down). A station manager or company admin (`canManage`) can mark it not
 * paid or void it.
 *
 * Give it the list's row (`session`), shown at once while the full session
 * loads, or only its id (`sessionId`), as from a sale.
 */
export function SessionPanel({
  session,
  sessionId,
  canManage = false,
  onClose,
  onChanged,
  onOpenSale,
}: {
  session?: ChargingSession | null;
  sessionId?: string;
  canManage?: boolean;
  onClose: () => void;
  /** After it was marked not paid or voided, with the session as it is now: reload the lists. */
  onChanged?: (s: ChargingSession) => void;
  /** Opens its sale on this page, instead of linking to Transactions. */
  onOpenSale?: (sale: SessionSale) => void;
}) {
  const id = session?.id ?? sessionId ?? '';
  // How often to refresh follows the status shown last: while open, every 30 seconds
  // with live updates (they load it at once when its station changes), every 3 without; once otherwise.
  const [status, setStatus] = useState<string | null>(session?.status ?? null);
  const [stationId, setStationId] = useState<string | null>(session?.station_id ?? null);
  const live = useLive(stationId);
  const detail = usePolled<SessionDetail>(id || null, () => getSession(id), status ? sessionViewPollMs(status, live.on) : null, live.nudge);
  // What the API answered to Void or Mark not paid, until the next load replaces it.
  const [after, setAfter] = useState<{ over: SessionDetail | null; session: ChargingSession; message: string } | null>(null);
  const s = after && after.over === detail.data ? after.session : (detail.data ?? session ?? null);
  if (s && s.status !== status) setStatus(s.status);
  if (s?.station_id && s.station_id !== stationId) setStationId(s.station_id);

  if (!s) {
    return (
      <SidePanel open onClose={onClose} size={640} title="Charging session">
        {detail.error ? (
          <PanelError message="The session could not be loaded." onRetry={detail.reload} />
        ) : (
          <PanelSkeleton rows={6} />
        )}
      </SidePanel>
    );
  }

  const charging = s.status === 'charging';
  const st = sessionStatusOf(s.status);
  const taken = takenByText(s);
  const points = chartPoints(detail.data?.samples);
  // As of the readings it describes, so the chart redraws with each poll rather than each second.
  const summary = chartSummary(s, points, detail.updatedAt ?? 0);
  const closed = (next: ChargingSession, message: string) => {
    setAfter({ over: detail.data, session: next, message });
    detail.reload();
    onChanged?.(next);
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      size={640}
      title={`${s.charger_name} · connector ${s.connector_id}`}
      description={`Session started ${kigaliExact(s.started_at)}, Kigali time`}
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <StatusChip tone={st.tone} icon={st.icon}>
            {st.label}
          </StatusChip>
          {taken ? (
            <StatusChip tone="neutral" icon={UserRound}>
              {taken}
            </StatusChip>
          ) : null}
          <span className="text-13 text-text-muted">{`Number ${s.pump_number} · charger transaction ${s.ocpp_transaction_id}`}</span>
        </div>
        <div aria-live="polite">{after ? <Banner tone="success" title={after.message} /> : null}</div>
        {s.received_late ? (
          <Banner tone="info" icon={ClockExclamationPoint} title="Received late">
            The charger sent this charge long after it happened, for example after being offline. The times are the
            charger’s own.
          </Banner>
        ) : null}

        <dl className="m-0 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Fact label="Started">{kigaliExact(s.started_at)}</Fact>
          <Fact label="Stopped">{s.stopped_at ? kigaliExact(s.stopped_at) : 'Still charging'}</Fact>
          <Fact label={charging ? 'Charging for' : 'Duration'}>
            <Elapsed start={s.started_at} stop={s.stopped_at} />
          </Fact>
          <Fact label="Stop reason">{s.stopped_at ? stopReasonText(s.stop_reason) : 'Still charging'}</Fact>
          <Fact label="Price per kWh">{pricePerKwh(s.unit_price)}</Fact>
          <Fact label={charging ? 'Energy so far' : 'Energy'}>{kwhText(s.kwh)}</Fact>
          <Fact label={charging ? 'Amount so far' : 'Amount'}>
            <span className="font-semibold">{rwfText(s.amount)}</span>
          </Fact>
          {charging ? <Fact label="Power now">{s.power_kw === null ? 'No reading yet' : kwText(s.power_kw)}</Fact> : null}
          {s.soc_percent !== null ? <Fact label="Battery">{`${Math.round(s.soc_percent)}%`}</Fact> : null}
          {charging && s.voltage_v != null ? <Fact label="Voltage now">{voltText(s.voltage_v)}</Fact> : null}
          {charging && s.current_a != null ? <Fact label="Current now">{ampText(s.current_a)}</Fact> : null}
          <Fact label="Started with">{startedWithText(s)}</Fact>
        </dl>

        <PaymentSection s={s} onOpenSale={onOpenSale} />

        <section aria-labelledby="session-chart" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 id="session-chart" className="m-0 text-15 font-semibold text-text">
              Over time
            </h3>
            {charging ? <span className="text-12 text-text-muted">{live.on ? 'Updates live' : `Refreshes every ${OPEN_POLL_MS / 1000} seconds`}</span> : null}
          </div>
          {detail.error && !detail.data ? (
            <PanelError message="The meter readings could not be loaded." onRetry={detail.reload} />
          ) : !detail.data ? (
            <PanelSkeleton rows={3} />
          ) : (
            <SessionChart points={points} summary={summary} />
          )}
        </section>

        {canManage ? <CloseCharge key={s.status} s={s} onDone={closed} /> : null}
      </div>
    </SidePanel>
  );
}

/* ------------------------------------------------------------------ The chart */

const TICK = { fill: 'var(--text-muted)', fontSize: 'var(--text-11)', fontFamily: 'var(--font-mono)' };
const MARGIN = { top: 8, right: 8, bottom: 8, left: 0 };
/** One width for both value axes, so the two plots line up on the time axis. */
const AXIS_WIDTH = 44;
const number = (v: number) => v.toLocaleString('en-US');

/** The reading under the pointer: its time, the energy so far, the power, the battery, voltage and current. */
function ReadingTip({ active, payload }: TooltipContentProps) {
  const p = payload?.[0]?.payload as ChartPoint | undefined;
  if (!active || !p) return null;
  return (
    <div className="flex flex-col gap-1 rounded-control border border-border bg-surface px-3 py-2 text-12 text-text">
      <span className="font-mono text-text-muted">{kigaliClock(p.at, true)}</span>
      {p.kwh !== null ? <span>{`Energy ${kwhText(p.kwh)}`}</span> : null}
      {p.kw !== null ? <span>{`Power ${kwText(p.kw)}`}</span> : null}
      {p.soc !== null ? <span>{`Battery ${Math.round(p.soc)}%`}</span> : null}
      {p.volts !== null ? <span>{`Voltage ${voltText(p.volts)}`}</span> : null}
      {p.amps !== null ? <span>{`Current ${ampText(p.amps)}`}</span> : null}
    </div>
  );
}

/** A small chart's title, with a key in its line's colour so identity is never colour alone. */
function ChartTitle({ swatch, children }: { swatch: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-12 font-medium text-text-secondary">
      <span aria-hidden className={cx('h-0.5 w-3 shrink-0 rounded-full', swatch)} />
      {children}
    </span>
  );
}

/**
 * The session's meter readings over time: energy so far (kWh) above, power
 * (kW) below, each on its own axis and sharing the time axis, with one pointer
 * across both. The summary sentence and a hidden table say the same in text.
 */
export function SessionChart({ points, summary }: { points: ChartPoint[]; summary: string }) {
  const table = thinRows(points);
  const thinned = table.length < points.length;
  const hasSoc = points.some((p) => p.soc !== null);
  const hasVolts = points.some((p) => p.volts !== null);
  const hasAmps = points.some((p) => p.amps !== null);
  const domain: [number, number] = points.length ? [points[0].at, points[points.length - 1].at] : [0, 1];
  const xAxis = { dataKey: 'at', type: 'number' as const, scale: 'time' as const, domain, allowDataOverflow: true };
  const yAxis = { width: AXIS_WIDTH, tick: TICK, tickLine: false, axisLine: false, tickFormatter: number };
  const grid = <CartesianGrid vertical={false} stroke="var(--border)" />;
  const cursor = { stroke: 'var(--border-strong)', strokeWidth: 1 };
  const activeDot = (color: string) => ({ r: 4, fill: color, stroke: 'var(--surface)', strokeWidth: 2 });

  return (
    <figure className="m-0 flex flex-col gap-3">
      <figcaption className="text-13 leading-[1.5] text-text-secondary">{summary}</figcaption>
      {points.length >= 2 ? (
        <div aria-hidden className="flex flex-col gap-1">
          <ChartTitle swatch="bg-chart-1">Energy so far (kWh)</ChartTitle>
          <AreaChart responsive className="h-40 w-full" data={points} syncId="charging-session" margin={MARGIN} accessibilityLayer={false}>
            {grid}
            <XAxis {...xAxis} hide />
            <YAxis {...yAxis} />
            <Tooltip content={ReadingTip} cursor={cursor} isAnimationActive={false} />
            <Area
              dataKey="kwh"
              type="linear"
              stroke="var(--chart-1)"
              strokeWidth={2}
              fill="var(--chart-1)"
              fillOpacity={0.1}
              dot={false}
              activeDot={activeDot('var(--chart-1)')}
              connectNulls
              isAnimationActive={false}
            />
          </AreaChart>
          <ChartTitle swatch="bg-chart-3">Power (kW)</ChartTitle>
          <LineChart responsive className="h-36 w-full" data={points} syncId="charging-session" margin={MARGIN} accessibilityLayer={false}>
            {grid}
            <XAxis
              {...xAxis}
              tick={TICK}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              tickFormatter={(v: number) => kigaliClock(v)}
              minTickGap={40}
            />
            <YAxis {...yAxis} />
            {/* The energy chart's tooltip shows the whole reading; this one only draws the pointer. */}
            <Tooltip content={() => null} cursor={cursor} isAnimationActive={false} />
            <Line
              dataKey="kw"
              type="linear"
              stroke="var(--chart-3)"
              strokeWidth={2}
              dot={false}
              activeDot={activeDot('var(--chart-3)')}
              connectNulls
              isAnimationActive={false}
            />
          </LineChart>
          <span className="self-end font-mono text-11 text-text-muted">Kigali time</span>
        </div>
      ) : null}
      {points.length ? (
        // sr-only on the wrapper: a table sizes to its content and would ignore it.
        <div className="sr-only">
          <table>
            <caption>{`Meter readings, oldest first${thinned ? `, ${table.length} of ${points.length} shown` : ''}`}</caption>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Energy so far</th>
                <th scope="col">Power</th>
                {hasSoc ? <th scope="col">Battery</th> : null}
                {hasVolts ? <th scope="col">Voltage</th> : null}
                {hasAmps ? <th scope="col">Current</th> : null}
              </tr>
            </thead>
            <tbody>
              {table.map((p, i) => (
                <tr key={`${p.at}-${i}`}>
                  <th scope="row">{kigaliClock(p.at, true)}</th>
                  <td>{p.kwh === null ? 'No reading' : kwhText(p.kwh)}</td>
                  <td>{p.kw === null ? 'No reading' : kwText(p.kw)}</td>
                  {hasSoc ? <td>{p.soc === null ? 'No reading' : `${Math.round(p.soc)}%`}</td> : null}
                  {hasVolts ? <td>{p.volts === null ? 'No reading' : voltText(p.volts)}</td> : null}
                  {hasAmps ? <td>{p.amps === null ? 'No reading' : ampText(p.amps)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </figure>
  );
}
