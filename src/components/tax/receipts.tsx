'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { DatePicker, Drawer, Popover, Segmented } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { CalendarDays, Mail, MessageCircle, Printer, RotateCw, Send } from 'lucide-react';
import { Banner, Button, StatusChip, TextField } from '@/components/ui';
import { focusRing } from '@/components/ui/focus';
import { PanelError, PanelSkeleton } from '@/components/overview/panels';
import { cx } from '@/lib/cx';
import { fullDate } from '@/lib/dates';
import { kigaliWindow } from '@/lib/kigali';
import {
  cents,
  customerText,
  getSaleReceipts,
  kigaliDay,
  payLabel,
  pointName,
  printReceipt,
  receiptNumber,
  receiptState,
  retryReceipt,
  rraReason,
  sendReceipt,
  whole,
  type EbmReceipt,
  type PrintedReceipt,
  type ReceiptFilter,
  type SaleReceipt,
  type SaleReceiptPage,
  type SaleReceipts,
} from './data';
import { cell, head, numCell } from './figures';

/* ------------------------------------------------------------ date range */

export interface DayRange {
  /** Kigali days, YYYY-MM-DD, both included. */
  from: string;
  to: string;
}

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const noon = (d: string) => new Date(`${d}T12:00:00Z`);

/** "Today", "Yesterday", "24 Nov", "20 to 24 Nov". */
export function rangeLabel(r: DayRange, now: number): string {
  const today = kigaliDay(now);
  if (r.from === r.to) {
    if (r.from === today) return 'Today';
    if (r.from === kigaliDay(now - 86_400_000)) return 'Yesterday';
    return SHORT.format(noon(r.from));
  }
  return `${SHORT.format(noon(r.from))} to ${SHORT.format(noon(r.to))}`;
}

/** "Tuesday 24 November 2026", or "20 to 24 Nov 2026" for several days. */
export function rangeLong(r: DayRange): string {
  if (r.from === r.to) return fullDate(noon(r.from), 'UTC');
  return `${SHORT.format(noon(r.from))} to ${SHORT.format(noon(r.to))} ${r.to.slice(0, 4)}`;
}

/** The API's timestamps for whole Kigali days. */
export const rangeWindow = (r: DayRange) => kigaliWindow(r) as { from: string; to: string };

/** The header's day: a button that offers today, yesterday, the last 7 days, or dates of your own (92 days at most). */
export function RangeButton({ value, onChange, now }: { value: DayRange; onChange: (r: DayRange) => void; now: number }) {
  const [open, setOpen] = useState(false);
  const today = kigaliDay(now);
  const day = (n: number) => kigaliDay(now - n * 86_400_000);
  const presets: Array<{ label: string; range: DayRange }> = [
    { label: 'Today', range: { from: today, to: today } },
    { label: 'Yesterday', range: { from: day(1), to: day(1) } },
    { label: 'Last 7 days', range: { from: day(6), to: today } },
    { label: 'This month', range: { from: `${today.slice(0, 8)}01`, to: today } },
  ];
  const pick = (r: DayRange) => {
    onChange(r);
    setOpen(false);
  };
  const content = (
    <div className="flex w-72 flex-col gap-3">
      <div className="flex flex-col">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => pick(p.range)}
            className={cx(
              'cursor-pointer rounded-badge border-0 bg-transparent px-2 py-2 text-left text-14 text-text hover:bg-surface-muted',
              p.range.from === value.from && p.range.to === value.to && 'font-semibold',
              focusRing,
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <DatePicker.RangePicker
        aria-label="Dates"
        value={[dayjs(value.from), dayjs(value.to)]}
        allowClear={false}
        disabledDate={(d: Dayjs, info) => {
          if (d.format('YYYY-MM-DD') > today) return true;
          const start = info?.from;
          return Boolean(start && Math.abs(d.diff(start, 'day')) > 91);
        }}
        onChange={(v) => {
          if (v?.[0] && v[1]) pick({ from: v[0].format('YYYY-MM-DD'), to: v[1].format('YYYY-MM-DD') });
        }}
      />
    </div>
  );
  return (
    <Popover open={open} onOpenChange={setOpen} trigger="click" placement="bottomRight" content={content}>
      <Button icon={CalendarDays}>{rangeLabel(value, now)}</Button>
    </Popover>
  );
}

/* --------------------------------------------------------------- filters */

export type Filter = 'all' | ReceiptFilter;

/** The design's filter chips: All · 46, Signed · 42, Waiting · 1, Failed · 2, Refunds · 1. */
export function FilterChips({
  value,
  counts,
  onChange,
}: {
  value: Filter;
  counts: SaleReceiptPage['counts'] | null;
  onChange: (f: Filter) => void;
}) {
  const chips: Array<{ key: Filter; label: string; n?: number }> = [
    { key: 'all', label: 'All', n: counts?.all },
    { key: 'signed', label: 'Signed', n: counts?.signed },
    { key: 'waiting', label: 'Waiting', n: counts?.waiting },
    { key: 'failed', label: 'Failed', n: counts?.failed },
    { key: 'refund', label: 'Refunds', n: counts?.refunds },
  ];
  return (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
      {chips.map((c) => {
        const on = c.key === value;
        return (
          <button
            key={c.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(c.key)}
            className={cx(
              'h-8 cursor-pointer rounded-control border px-3 text-13 font-medium whitespace-nowrap transition-colors',
              on ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface text-text hover:border-border-strong',
              focusRing,
            )}
          >
            {c.label}
            {c.n != null ? ` · ${whole(c.n)}` : ''}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ table */

const clockOf = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kigali' }).format(new Date(iso));
const dayClock = (iso: string) =>
  `${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Kigali' }).format(new Date(iso))} ${clockOf(iso)}`;

/** The receipt's place in time: 09:24 on a one-day list, 24 Nov 09:24 over several days. */
export const receiptTime = (iso: string, oneDay: boolean) => (oneDay ? clockOf(iso) : dayClock(iso));

const linkLook = cx(
  'cursor-pointer rounded-badge border-0 bg-transparent p-0 text-13 font-medium whitespace-nowrap text-text hover:underline disabled:cursor-default disabled:opacity-60',
  focusRing,
);

export function ReceiptsTable({
  rows,
  oneDay,
  canRetry,
  retrying,
  onOpen,
  onRetry,
}: {
  rows: SaleReceipt[];
  oneDay: boolean;
  canRetry: boolean;
  retrying: string | null;
  onOpen: (r: SaleReceipt) => void;
  onRetry: (r: SaleReceipt) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-250 border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            {['Time', 'Pump', 'Customer'].map((h) => (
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
            {['Payment', 'EBM receipt', 'Status'].map((h) => (
              <th key={h} scope="col" className={head}>
                {h}
              </th>
            ))}
            <th scope="col" className={head}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const state = receiptState(r);
            const sign = r.rcpt_ty_cd === 'R' ? -1 : 1;
            const number = receiptNumber(r);
            const who = customerText(r);
            return (
              <tr key={r.receipt_id}>
                <td className={cx(cell, 'font-mono text-13 whitespace-nowrap text-text-secondary')}>{receiptTime(r.at, oneDay)}</td>
                <td className={cx(cell, 'text-14 whitespace-nowrap text-text')}>{pointName(r)}</td>
                <td className={cx(cell, 'max-w-60 truncate text-14 text-text')} title={who ?? undefined}>
                  {who ?? <span className="text-text-muted">—</span>}
                </td>
                <td className={numCell}>{whole(sign * r.total_amount)}</td>
                <td className={numCell}>{cents(sign * r.vat_amount)}</td>
                <td className={cx(cell, 'text-14 whitespace-nowrap text-text')}>{payLabel(r.payment_method, r.other_method)}</td>
                <td className={cx(cell, 'font-mono text-13 whitespace-nowrap text-text')}>
                  {number ?? <span className="text-text-muted">—</span>}
                </td>
                <td className={cell}>
                  <StatusChip tone={state.tone}>{state.label}</StatusChip>
                </td>
                <td className={cx(cell, 'text-right')}>
                  {r.status === 'signed' ? (
                    <button type="button" className={linkLook} onClick={() => onOpen(r)}>
                      View receipt
                    </button>
                  ) : r.status === 'failed' && canRetry ? (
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
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The red banner over the list: which sales RRA refused or never answered, and why. */
export function failedSummary(rows: SaleReceipt[], total: number, oneDay: boolean): { title: string; detail: string; action: string } {
  const listed = rows.slice(0, 3).map((r) => `${pointName(r)} · ${receiptTime(r.at, oneDay)} · ${rraReason(r)}.`);
  const more = total - Math.min(rows.length, 3);
  const noun = total === 1 ? 'sale' : 'sales';
  return {
    title: `${whole(total)} ${noun} did not reach RRA`,
    detail: [...listed, more > 0 ? `And ${whole(more)} more.` : ''].filter(Boolean).join(' '),
    action: total === 1 ? 'Retry' : total === 2 ? 'Retry both' : `Retry all ${whole(total)}`,
  };
}

/* ---------------------------------------------------------------- receipt */

/** A receipt as the till prints it: the API's lines in Geist Mono, the QR code in place. */
export function ReceiptPaper({ printed }: { printed: PrintedReceipt }) {
  return (
    <div className="mx-auto w-full max-w-90 rounded-badge border border-border bg-surface px-6 py-6 font-mono text-12 leading-relaxed text-text">
      {printed.lines.map((line, i) => {
        if (line.kind === 'rule') return <hr key={i} className="my-2 border-0 border-t border-border-strong" />;
        if (line.kind === 'qr') {
          return (
            <svg
              key={i}
              role="img"
              aria-label="RRA verification QR code"
              viewBox={`-2 -2 ${printed.qr.size + 4} ${printed.qr.size + 4}`}
              className="mx-auto my-2 block size-30 bg-surface"
              shapeRendering="crispEdges"
            >
              <path d={printed.qr.path} fill="currentColor" />
            </svg>
          );
        }
        if (line.kind === 'row') {
          return (
            <div key={i} className={cx('flex justify-between gap-3', line.bold && 'font-semibold')}>
              <span className="min-w-0 break-words">{line.left}</span>
              <span className="shrink-0 text-right">{line.right}</span>
            </div>
          );
        }
        return (
          <p
            key={i}
            className={cx(
              'm-0 break-words',
              line.align === 'center' ? 'text-center' : 'text-left',
              line.bold && 'font-semibold',
              line.big && 'text-16',
            )}
          >
            {line.text}
          </p>
        );
      })}
    </div>
  );
}

const fullClock = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Africa/Kigali' }).format(new Date(iso));

/** "Receipt 1398/1415 NS", or "Sale at 09:11" before RRA signs it. */
export function drawerTitle(row: SaleReceipt): string {
  const number = receiptNumber(row);
  if (number) return `Receipt ${number}`;
  return `${row.rcpt_ty_cd === 'R' ? 'Refund' : 'Sale'} at ${clockOf(row.at)}`;
}

/** "Signed by RRA at 09:24:13 · Pump 1 · Aline Uwase". */
export function drawerSubtitle(row: SaleReceipt & { attendant_name?: string | null }): string {
  const state = receiptState(row);
  const when =
    row.status === 'signed' && row.signed_at
      ? `Signed by RRA at ${fullClock(row.signed_at)}`
      : state.key === 'failed'
        ? 'RRA did not sign it'
        : state.key === 'cancelled'
          ? 'Undone before RRA signed it'
          : 'Waiting for RRA';
  return [when, pointName(row), row.attendant_name].filter((p) => p && p !== '—').join(' · ');
}

/**
 * One receipt, laid out from the API's printed lines with its QR code; for a
 * receipt RRA has not signed, why not. Print and send follow RRA's rule: the
 * first is the original, every later one a copy RRA signs and marks COPY.
 */
export function ReceiptDrawer({
  row,
  canRetry,
  onClose,
  onRetried,
}: {
  row: SaleReceipt & { attendant_name?: string | null };
  canRetry: boolean;
  onClose: () => void;
  onRetried: () => void;
}) {
  const [data, setData] = useState<SaleReceipts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; title: string; body?: string; link?: string } | null>(null);
  const [busy, setBusy] = useState<'print' | 'retry' | null>(null);

  useEffect(() => {
    let live = true;
    getSaleReceipts(row.transaction_id)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [row.transaction_id, nonce]);

  const receipt: EbmReceipt | undefined = data?.receipts.find((r) => r.id === row.receipt_id);
  const signed = row.status === 'signed';
  // Has the customer been given it already? Then a print or a send is a copy.
  const given = Boolean(receipt?.issued_at) || Boolean(data?.receipts.some((r) => r.sales_ty_cd === 'C' && r.issued_at));

  const print = async () => {
    // Opened now, while the click still counts, so the browser lets it through.
    const tab = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
    setBusy('print');
    setNotice(null);
    try {
      const res = await printReceipt(row.receipt_id);
      if (tab) tab.location.href = res.link;
      setNotice({
        tone: 'success',
        title: res.copy ? `Copy ${res.number} ready to print` : `Receipt ${res.number} ready to print`,
        body: res.copy
          ? 'RRA signed it as a copy; it says COPY, as RRA requires for every print after the first.'
          : 'This is the original. Any later print or send is a copy RRA signs.',
        link: tab ? undefined : res.link,
      });
      setNonce((n) => n + 1);
    } catch (e) {
      tab?.close();
      setNotice({ tone: 'danger', title: e instanceof Error ? e.message : 'The receipt could not be printed.' });
    } finally {
      setBusy(null);
    }
  };

  const retry = async () => {
    setBusy('retry');
    setNotice(null);
    try {
      await retryReceipt(row.receipt_id);
      setNotice({ tone: 'success', title: 'Sent to RRA again', body: 'The list shows the answer in a moment.' });
      onRetried();
    } catch (e) {
      setNotice({ tone: 'danger', title: e instanceof Error ? e.message : 'It could not be sent again.' });
    } finally {
      setBusy(null);
    }
  };

  const footer = signed ? (
    <div className="flex justify-end gap-2.5 py-1">
      {/* The outline set here: antd's border colour does not reach a drawer's portal. */}
      <Button icon={Printer} loading={busy === 'print'} disabled={!data} onClick={print} className="border-border-strong">
        {given ? 'Print a copy' : 'Print receipt'}
      </Button>
      <Button kind="primary" icon={Send} disabled={!data || sending} onClick={() => setSending(true)}>
        Send to customer
      </Button>
    </div>
  ) : row.status === 'failed' || row.status === 'pending' ? (
    canRetry ? (
      <div className="flex justify-end gap-2.5 py-1">
        <Button kind="primary" icon={RotateCw} loading={busy === 'retry'} onClick={retry}>
          {row.status === 'failed' ? 'Retry' : 'Send now'}
        </Button>
      </div>
    ) : null
  ) : null;

  return (
    <Drawer
      open
      onClose={onClose}
      size={520}
      title={
        <div className="flex flex-col gap-0.5">
          <span>{drawerTitle(row)}</span>
          <span className="text-13 font-normal text-text-secondary">{drawerSubtitle(row)}</span>
        </div>
      }
      footer={footer}
      styles={{ body: { background: 'var(--surface-muted)' } }}
    >
      <div className="flex flex-col gap-4">
        {notice ? (
          <Banner tone={notice.tone} title={notice.title}>
            {notice.body}
            {notice.link ? (
              <>
                {' '}
                <a href={notice.link} target="_blank" rel="noreferrer" className="font-semibold text-link">
                  Open the receipt
                </a>
              </>
            ) : null}
          </Banner>
        ) : null}
        {error ? (
          <PanelError message="The receipt could not be loaded." onRetry={() => { setError(null); setNonce((n) => n + 1); }} />
        ) : !data ? (
          <PanelSkeleton rows={10} />
        ) : signed && receipt?.printed ? (
          <ReceiptPaper printed={receipt.printed} />
        ) : (
          <NotSigned row={row} receipt={receipt} />
        )}
        {sending && receipt ? (
          <SendForm
            receiptId={receipt.id}
            copy={given}
            onCancel={() => setSending(false)}
            onSent={(title, body) => {
              setSending(false);
              setNotice({ tone: 'success', title, body });
              setNonce((n) => n + 1);
            }}
          />
        ) : null}
        {data?.deliveries.length ? (
          <p className="m-0 text-12 text-text-muted">
            Sent before:{' '}
            {data.deliveries
              .map((d) => `${d.channel === 'email' ? 'email' : 'WhatsApp'} to ${d.recipient} at ${dayClock(d.created_at)}`)
              .join('; ')}
          </p>
        ) : null}
      </div>
    </Drawer>
  );
}

function NotSigned({ row, receipt }: { row: SaleReceipt; receipt: EbmReceipt | undefined }) {
  const state = receiptState(row);
  const next = receipt?.next_attempt_at ?? row.next_attempt_at;
  return (
    <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5">
      <StatusChip tone={state.tone} className="self-start">
        {state.label}
      </StatusChip>
      <p className="m-0 text-14 text-text">
        {state.key === 'cancelled'
          ? 'The sale was undone before RRA signed it, so its receipt was cancelled. Nothing went to RRA.'
          : state.key === 'failed'
            ? `${rraReason(row)}. Relai stopped trying; retry once the problem is fixed.`
            : row.result_cd
              ? `${rraReason(row)}. Relai keeps sending it for about seven hours, then marks it failed.`
              : 'It goes to RRA in a moment.'}
      </p>
      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 text-13">
        <dt className="text-text-secondary">Amount</dt>
        <dd className="m-0 text-right font-mono text-text">RWF {whole(row.total_amount)}</dd>
        <dt className="text-text-secondary">VAT</dt>
        <dd className="m-0 text-right font-mono text-text">RWF {cents(row.vat_amount)}</dd>
        <dt className="text-text-secondary">Payment</dt>
        <dd className="m-0 text-right text-text">{payLabel(row.payment_method, row.other_method)}</dd>
        <dt className="text-text-secondary">Tries</dt>
        <dd className="m-0 text-right font-mono text-text">{whole(receipt?.attempts ?? row.attempts)}</dd>
        {state.key === 'waiting' && next ? (
          <>
            <dt className="text-text-secondary">Next try</dt>
            <dd className="m-0 text-right font-mono text-text">{dayClock(next)}</dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}

/** Email or WhatsApp: the API emails the PDF, or gives the WhatsApp link to open. */
function SendForm({
  receiptId,
  copy,
  onCancel,
  onSent,
}: {
  receiptId: string;
  copy: boolean;
  onCancel: () => void;
  onSent: (title: string, body: string) => void;
}) {
  const [channel, setChannel] = useState<'email' | 'whatsapp'>('whatsapp');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!to.trim()) {
      setError(channel === 'email' ? 'Enter the customer’s email address.' : 'Enter the customer’s phone number.');
      return;
    }
    // WhatsApp opens in a new tab with the message written in: opened now, while the click counts.
    const tab = channel === 'whatsapp' && typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
    setSaving(true);
    setError(null);
    try {
      const res = await sendReceipt(receiptId, channel, to);
      if (tab && res.whatsapp_url) tab.location.href = res.whatsapp_url;
      else tab?.close();
      onSent(
        channel === 'email' ? `Emailed to ${res.sent_to}` : `WhatsApp opened for ${res.sent_to}`,
        res.copy ? `It was a copy (${res.number}), signed by RRA as one.` : `It was the original (${res.number}).`,
      );
    } catch (err) {
      tab?.close();
      setError(err instanceof Error ? err.message : 'The receipt could not be sent.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-15 font-semibold text-text">Send to customer</h3>
        <p className="m-0 text-13 text-text-secondary">
          {copy
            ? 'The customer already has this receipt, so this one is a copy RRA signs. It says COPY.'
            : 'The first receipt the customer gets is the original; any later one is a copy.'}
        </p>
      </div>
      <Segmented<'email' | 'whatsapp'>
        aria-label="Send by"
        value={channel}
        onChange={(v) => {
          setChannel(v);
          setError(null);
        }}
        options={[
          { value: 'whatsapp', label: 'WhatsApp', icon: <MessageCircle size={14} aria-hidden /> },
          { value: 'email', label: 'Email', icon: <Mail size={14} aria-hidden /> },
        ]}
      />
      <TextField
        label={channel === 'email' ? 'Email address' : 'Phone number'}
        value={to}
        onChange={(e) => setTo(e.target.value)}
        error={error ?? undefined}
        inputMode={channel === 'email' ? 'email' : 'tel'}
        autoComplete="off"
        autoFocus
        hint={channel === 'email' ? 'The receipt goes as a PDF.' : 'WhatsApp opens with the message and the link to the receipt.'}
      />
      <div className="flex justify-end gap-2.5">
        <Button kind="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button kind="primary" icon={Send} htmlType="submit" loading={saving}>
          Send
        </Button>
      </div>
    </form>
  );
}
