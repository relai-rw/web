'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { Segmented } from 'antd';
import { Ban, CalendarX2, Check, CircleCheck, Download, FileCheck, FilePen, Mail, Send, Trash2, Wallet, type LucideIcon } from 'lucide-react';
import { Banner, Button, DateField, Panel, SidePanel, StatusChip, TableFooter, TextField, focusRing, type BannerTone, type StatusTone } from '@/components/ui';
import { PanelError, PanelSkeleton, num, rwf } from '@/components/overview/panels';
import { PanelLink } from '@/components/customers/views';
import { PERIOD, billingOf } from '@/components/customers/billing';
import type { Billing, BillingPeriod } from '@/components/customers/types';
import { cx } from '@/lib/cx';
import { formatMeter, productName, unitLabel } from '@/lib/product-types';
import {
  METHOD,
  NOTE_MAX,
  REASON_MAX,
  REFERENCE_MAX,
  checkPayment,
  checkReason,
  createInvoice,
  dayLabel,
  downloadInvoicePdf,
  getInvoice,
  invoiceState,
  issueInvoice,
  kigaliToday,
  leftToPay,
  listInvoices,
  livePayments,
  periodLabel,
  recordInvoicePayment,
  removeInvoicePayment,
  sendInvoice,
  voidInvoice,
  type Invoice,
  type InvoiceLine,
  type InvoiceList,
  type InvoicePayment,
  type InvoiceRow,
  type InvoiceState,
  type InvoiceStatus,
  type PaymentDraft,
  type PaymentMethod,
  type PaymentProblems,
} from './data';

/** "Mon 23 Nov, 08:00", in Kigali. */
export const when = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kigali',
  }).format(new Date(iso));

const price = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** Each status on screen with its tone and icon. Colour is never the only mark. */
export const STATUS: Record<InvoiceState, { label: string; tone: StatusTone; icon: LucideIcon }> = {
  draft: { label: 'Draft', tone: 'warning', icon: FilePen },
  issued: { label: 'Issued', tone: 'info', icon: Send },
  overdue: { label: 'Overdue', tone: 'danger', icon: CalendarX2 },
  paid: { label: 'Paid', tone: 'success', icon: CircleCheck },
  void: { label: 'Void', tone: 'neutral', icon: Ban },
};

/** The invoice's own status: Draft, Issued, Paid or Void. Being overdue is shown beside it. */
export function InvoiceStatusChip({ status }: { status: InvoiceStatus }) {
  const s = STATUS[status];
  return (
    <StatusChip tone={s.tone} icon={s.icon}>
      {s.label}
    </StatusChip>
  );
}

export function OverdueChip() {
  const s = STATUS.overdue;
  return (
    <StatusChip tone={s.tone} icon={s.icon}>
      {s.label}
    </StatusChip>
  );
}

const head = 'px-3 py-2.5 text-left type-overline text-11 font-medium whitespace-nowrap text-text-muted first:pl-5 last:pr-5';
const cell = 'border-t border-border px-3 py-3 align-top first:pl-5 last:pr-5';
const none = <span className="text-text-muted">—</span>;

/* ----------------------------------------------------------------- List */

/** Invoices, newest first. A row opens the invoice; its number is the keyboard's way in. */
export function InvoicesTable({
  rows,
  onOpen,
  showCustomer = true,
}: {
  rows: InvoiceRow[];
  onOpen: (r: InvoiceRow) => void;
  /** Off on a customer's own page. */
  showCustomer?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className={cx('w-full border-collapse', showCustomer ? 'min-w-240' : 'min-w-180')}>
        <thead className="bg-surface-muted">
          <tr>
            <th scope="col" className={head}>
              Number
            </th>
            {showCustomer ? (
              <th scope="col" className={head}>
                Customer
              </th>
            ) : null}
            <th scope="col" className={head}>
              Period
            </th>
            <th scope="col" className={cx(head, 'text-right')}>
              Sales
            </th>
            <th scope="col" className={cx(head, 'text-right')}>
              Total
            </th>
            <th scope="col" className={cx(head, 'text-right')}>
              Paid
            </th>
            <th scope="col" className={head}>
              Due date
            </th>
            <th scope="col" className={head}>
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => onOpen(r)} className="cursor-pointer transition-colors hover:bg-surface-muted">
              <th scope="row" className={cx(cell, 'text-left font-normal')}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(r);
                  }}
                  className={cx(
                    'cursor-pointer rounded-badge border-0 bg-transparent p-0 text-left font-mono text-13 font-semibold whitespace-nowrap text-text',
                    focusRing,
                  )}
                >
                  {r.number}
                </button>
              </th>
              {showCustomer ? <td className={cx(cell, 'text-14 font-semibold text-text')}>{r.customer.name}</td> : null}
              <td className={cx(cell, 'text-14 whitespace-nowrap text-text-secondary')}>{periodLabel(r.period_start, r.period_end)}</td>
              <td className={cx(cell, 'text-right font-mono text-13 text-text')}>{num(r.sales_count)}</td>
              <td className={cx(cell, 'text-right font-mono text-13 font-semibold text-text')}>{num(r.total)}</td>
              <td className={cx(cell, 'text-right font-mono text-13 text-text')}>{r.status === 'void' ? none : num(r.paid_amount)}</td>
              <td className={cell}>
                <span className="flex flex-wrap items-center gap-2">
                  <span className={cx('text-14 whitespace-nowrap', r.overdue ? 'text-danger' : 'text-text-secondary')}>
                    {r.due_on ? dayLabel(r.due_on) : <span className="text-text-muted">Not issued</span>}
                  </span>
                  {r.overdue ? <OverdueChip /> : null}
                </span>
              </td>
              <td className={cell}>
                <InvoiceStatusChip status={r.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------- One invoice */

/** The invoice's sales, as the PDF lists them: when and where, the vehicle, how much and the total. */
export function InvoiceLinesTable({ lines }: { lines: InvoiceLine[] }) {
  if (!lines.length) return <p className="m-0 text-13 text-text-secondary">No sales on this invoice.</p>;
  const th = 'px-3 py-2 text-left type-overline text-11 font-medium whitespace-nowrap text-text-muted first:pl-4 last:pr-4';
  const td = 'border-t border-border px-3 py-2.5 align-top first:pl-4 last:pr-4';
  return (
    <div className="overflow-x-auto rounded-card border border-border">
      <table className="w-full min-w-120 border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            <th scope="col" className={th}>
              Date and place
            </th>
            <th scope="col" className={th}>
              Plate and card
            </th>
            <th scope="col" className={cx(th, 'text-right')}>
              Quantity
            </th>
            <th scope="col" className={cx(th, 'text-right')}>
              Total, RWF
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}>
              <td className={td}>
                <span className="block text-13 whitespace-nowrap text-text">{when(l.timestamp)}</span>
                <span className="block text-12 text-text-muted">
                  {l.station_name} · {l.pump_label} · {productName(l.product_type)}
                </span>
              </td>
              <td className={td}>
                <span className="block font-mono text-13 whitespace-nowrap text-text">{l.vehicle_plate ?? 'No plate'}</span>
                <span className="block text-12 whitespace-nowrap text-text-muted">{l.card_label ? `Card ${l.card_label}` : 'No card'}</span>
              </td>
              <td className={cx(td, 'text-right')}>
                <span className="block font-mono text-13 whitespace-nowrap text-text">{formatMeter(l.quantity, l.unit)}</span>
                <span className="block text-12 whitespace-nowrap text-text-muted">
                  at {price(l.unit_price)} per {unitLabel(l.unit) === 'kWh' ? 'kWh' : 'litre'}
                </span>
              </td>
              <td className={cx(td, 'text-right font-mono text-13 font-semibold whitespace-nowrap text-text')}>{num(l.total_amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Payments, oldest first as recorded. A removed payment stays, struck out, with its reason. */
export function InvoicePaymentsList({
  payments,
  canRemove,
  onRemove,
}: {
  payments: InvoicePayment[];
  canRemove: boolean;
  onRemove: (p: InvoicePayment) => void;
}) {
  if (!payments.length) return <p className="m-0 text-13 text-text-secondary">No payments recorded yet.</p>;
  return (
    <ul className="m-0 flex list-none flex-col rounded-card border border-border p-0">
      {payments.map((p, i) => {
        const removed = Boolean(p.removed_at);
        const sub = [`Received ${dayLabel(p.received_on)}`, p.reference ? `Ref. ${p.reference}` : null, p.recorded_by_name ? `recorded by ${p.recorded_by_name}` : null]
          .filter(Boolean)
          .join(' · ');
        return (
          <li key={p.id} className={cx('flex items-start gap-3 px-4 py-3', i > 0 && 'border-t border-border')}>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className={cx('font-mono text-14 font-semibold', removed ? 'text-text-muted line-through' : 'text-text')}>{rwf(p.amount)}</span>
                <span className="text-14 text-text">{METHOD[p.method] ?? p.method}</span>
                {removed ? (
                  <StatusChip tone="neutral" icon={Trash2}>
                    Removed
                  </StatusChip>
                ) : null}
              </span>
              <span className="text-12 text-text-muted">{sub}</span>
              {p.note ? <span className="text-13 text-text-secondary">{p.note}</span> : null}
              {removed ? (
                <span className="text-13 text-text-secondary">
                  Removed {when(p.removed_at as string)}
                  {p.remove_reason ? `: ${p.remove_reason}` : ''}
                </span>
              ) : null}
            </div>
            {canRemove && !removed ? (
              <button
                type="button"
                aria-label={`Remove the payment of ${rwf(p.amount)} received ${dayLabel(p.received_on)}`}
                title="Remove"
                onClick={() => onRemove(p)}
                className={cx(
                  'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent text-text-muted hover:bg-danger-tint hover:text-danger',
                  focusRing,
                )}
              >
                <Trash2 size={16} aria-hidden />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

type Notice = { tone: BannerTone; title: string; body?: string };
type SubPanel = { form: 'pay' } | { form: 'void' } | { form: 'remove'; payment: InvoicePayment } | null;

/**
 * One invoice in a side panel: its totals, dates and email, the actions its
 * status allows, the sales on it and the payments against it. Loads itself;
 * `onChanged` tells the list behind it to reload after an action.
 */
export function InvoicePanel({
  invoiceId,
  canManage,
  onClose,
  onChanged,
}: {
  invoiceId: string;
  /** Company admins act; everyone else reads and downloads. */
  canManage: boolean;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [nonce, setNonce] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; invoice: Invoice } | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const key = `${invoiceId}:${nonce}`;
  useEffect(() => {
    let live = true;
    getInvoice(invoiceId)
      .then((invoice) => live && setLoaded({ key, invoice }))
      .catch((err: Error) => live && setFailed({ key, message: err.message }));
    return () => {
      live = false;
    };
  }, [invoiceId, key]);
  // The last copy stays on screen while it reloads after an action.
  const inv = loaded?.invoice.id === invoiceId ? loaded.invoice : null;
  const loadError = failed?.key === key ? failed.message : null;
  const reload = () => setNonce((n) => n + 1);

  const [open, setOpen] = useState<SubPanel>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<'issue' | 'send' | 'pdf' | null>(null);

  const changed = (n: Notice) => {
    setOpen(null);
    setNotice(n);
    reload();
    onChanged?.();
  };

  const email = inv?.customer.email ?? null;
  const live = inv ? livePayments(inv.payments) : [];
  const left = inv ? leftToPay(inv) : 0;

  const issue = async () => {
    if (!inv) return;
    setBusy('issue');
    try {
      const r = await issueInvoice(inv.id, Boolean(email));
      if (!email) {
        changed({ tone: 'success', title: `${inv.number} is issued.`, body: 'The customer has no email address. Download the PDF and send it to them another way.' });
      } else if (r.emailed) {
        changed({ tone: 'success', title: `${inv.number} is issued and emailed to ${r.emailed_to ?? email}.` });
      } else {
        changed({
          tone: 'warning',
          title: `${inv.number} is issued, but the email was not sent`,
          body: `${r.email_problem ? `${r.email_problem} ` : ''}Try Email invoice, or download the PDF and send it another way.`,
        });
      }
    } catch (err) {
      setNotice({ tone: 'danger', title: err instanceof Error ? err.message : 'The invoice could not be issued.' });
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    if (!inv) return;
    setBusy('send');
    try {
      const r = await sendInvoice(inv.id);
      if (r.emailed) changed({ tone: 'success', title: `${inv.number} is emailed to ${email} again.` });
      else setNotice({ tone: 'warning', title: 'The email was not sent', body: r.email_problem ?? 'Download the PDF and send it another way.' });
    } catch (err) {
      setNotice({ tone: 'danger', title: err instanceof Error ? err.message : 'The email could not be sent.' });
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    if (!inv) return;
    setBusy('pdf');
    try {
      await downloadInvoicePdf(inv.id, inv.number);
    } catch {
      setNotice({ tone: 'danger', title: 'The PDF could not be downloaded. Try again in a moment.' });
    } finally {
      setBusy(null);
    }
  };

  const actions: ReactNode[] = [];
  if (inv) {
    const pdf = (
      <Button key="pdf" icon={Download} loading={busy === 'pdf'} onClick={download}>
        Download PDF
      </Button>
    );
    const voidButton = (
      <Button key="void" kind="danger" icon={Ban} onClick={() => setOpen({ form: 'void' })}>
        Void invoice
      </Button>
    );
    if (inv.status === 'draft' && canManage) {
      actions.push(
        voidButton,
        <Button key="issue" kind="primary" icon={email ? Send : FileCheck} loading={busy === 'issue'} onClick={issue}>
          {email ? 'Issue and email' : 'Issue invoice'}
        </Button>,
      );
    }
    if (inv.status === 'issued') {
      if (canManage && live.length === 0) actions.push(voidButton);
      if (canManage && email)
        actions.push(
          <Button key="send" icon={Mail} loading={busy === 'send'} onClick={send}>
            {inv.emailed_at ? 'Email again' : 'Email invoice'}
          </Button>,
        );
      actions.push(pdf);
      if (canManage)
        actions.push(
          <Button key="pay" kind="primary" icon={Wallet} onClick={() => setOpen({ form: 'pay' })}>
            Record payment
          </Button>,
        );
    }
    if (inv.status === 'paid') actions.push(pdf);
  }

  const state = inv ? invoiceState(inv) : null;
  const rows: Array<[string, ReactNode]> = inv
    ? [
        ['Total', rwf(inv.total)],
        ['VAT included', rwf(inv.vat_amount)],
        ...(inv.status === 'void'
          ? []
          : ([
              ['Paid', rwf(inv.paid_amount)],
              ['Left to pay', rwf(left)],
            ] as Array<[string, ReactNode]>)),
        ['Period', periodLabel(inv.period_start, inv.period_end)],
        ['Sales', `${num(inv.sales_count)} ${inv.sales_count === 1 ? 'sale' : 'sales'} on account`],
        [
          'Due date',
          inv.due_on ? (
            <span key="due" className="inline-flex flex-wrap items-center justify-end gap-2">
              <span className={inv.overdue ? 'text-danger' : undefined}>{dayLabel(inv.due_on)}</span>
              {inv.overdue ? <OverdueChip /> : null}
            </span>
          ) : (
            <span key="due" className="text-text-muted">
              Set when it is issued
            </span>
          ),
        ],
        ...(inv.issued_at ? ([['Issued', when(inv.issued_at)]] as Array<[string, ReactNode]>) : []),
        [
          'Emailed',
          inv.emailed_at && inv.emailed_to ? (
            `To ${inv.emailed_to} · ${when(inv.emailed_at)}`
          ) : (
            <span key="mail" className="text-text-muted">
              {inv.status === 'draft' ? 'Not yet' : 'Not emailed'}
            </span>
          ),
        ],
      ]
    : [];

  return (
    <>
      <SidePanel
        open
        onClose={onClose}
        size={560}
        title={inv?.number ?? 'Invoice'}
        description={
          inv ? (
            <>
              <Link href={`/customers/${inv.customer.id}`} className="text-link no-underline hover:underline">
                {inv.customer.name}
              </Link>
              {` · ${periodLabel(inv.period_start, inv.period_end)}`}
            </>
          ) : undefined
        }
        footer={actions.length ? <div className="flex flex-wrap justify-end gap-2.5 py-1">{actions}</div> : undefined}
      >
        {loadError && !inv ? (
          <PanelError message="This invoice could not be loaded." onRetry={reload} />
        ) : !inv || !state ? (
          <PanelSkeleton rows={8} />
        ) : (
          <div className="flex flex-col gap-5">
            {notice ? (
              <Banner tone={notice.tone} title={notice.title}>
                {notice.body}
              </Banner>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <InvoiceStatusChip status={inv.status} />
              {inv.overdue ? <OverdueChip /> : null}
              {inv.auto ? <span className="text-12 text-text-muted">Made automatically at the end of the period</span> : null}
            </div>
            <div className="flex flex-col gap-1">
              <span className="type-overline text-text-muted">{inv.status === 'issued' ? 'Left to pay' : 'Total'}</span>
              <span className={cx('font-mono text-28 font-medium tracking-n20', inv.overdue ? 'text-danger' : 'text-text')}>
                {rwf(inv.status === 'issued' ? left : inv.total)}
              </span>
            </div>
            {inv.status === 'draft' && canManage && !email ? (
              <Banner tone="info" icon={Mail} title={`${inv.customer.name} has no email address`}>
                Issue the invoice, then download the PDF and send it another way. An email added on the customer’s page is used for the next one.
              </Banner>
            ) : null}
            {inv.status === 'draft' && canManage ? (
              <p className="m-0 text-13 text-text-secondary">Check the sales below. Issuing sets the due date from the customer’s payment terms.</p>
            ) : null}
            {inv.status === 'void' ? (
              <Banner tone="info" icon={Ban} title="This invoice is void">
                {inv.void_reason ? `Reason: ${inv.void_reason}. ` : ''}
                {inv.voided_at ? `Voided ${when(inv.voided_at)}. ` : ''}Its sales went back to not yet invoiced.
              </Banner>
            ) : null}
            <dl className="m-0 flex flex-col">
              {rows.map(([k, v], i) => (
                <div key={k} className={cx('flex items-baseline justify-between gap-6 py-2.5', i < rows.length - 1 && 'border-b border-border')}>
                  <dt className="shrink-0 text-14 text-text-secondary">{k}</dt>
                  <dd className={cx('m-0 min-w-0 text-right text-14 font-medium text-text', typeof v === 'string' && v.startsWith('RWF') && 'font-mono text-13')}>
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
            <section aria-labelledby={`${inv.id}-lines`} className="flex flex-col gap-2.5">
              <h3 id={`${inv.id}-lines`} className="m-0 text-15 font-semibold text-text">
                Sales on this invoice
              </h3>
              <InvoiceLinesTable lines={inv.lines} />
            </section>
            <section aria-labelledby={`${inv.id}-payments`} className="flex flex-col gap-2.5">
              <h3 id={`${inv.id}-payments`} className="m-0 text-15 font-semibold text-text">
                Payments
              </h3>
              <InvoicePaymentsList
                payments={inv.payments}
                canRemove={canManage && (inv.status === 'issued' || inv.status === 'paid')}
                onRemove={(payment) => setOpen({ form: 'remove', payment })}
              />
            </section>
          </div>
        )}
      </SidePanel>

      {inv && open?.form === 'pay' ? (
        <RecordPaymentPanel
          invoice={inv}
          onClose={() => setOpen(null)}
          onDone={(amount) =>
            changed({
              tone: 'success',
              title: amount >= left ? `Payment of ${rwf(amount)} recorded. ${inv.number} is paid.` : `Payment of ${rwf(amount)} recorded. ${rwf(left - amount)} is left to pay.`,
            })
          }
        />
      ) : null}
      {inv && open?.form === 'void' ? (
        <VoidInvoicePanel invoice={inv} onClose={() => setOpen(null)} onDone={() => changed({ tone: 'success', title: `${inv.number} is void. Its sales can go on the next invoice.` })} />
      ) : null}
      {inv && open?.form === 'remove' ? (
        <RemovePaymentPanel
          payment={open.payment}
          invoice={inv}
          onClose={() => setOpen(null)}
          onDone={() => changed({ tone: 'success', title: `The payment of ${rwf(open.payment.amount)} was removed. It is back in left to pay.` })}
        />
      ) : null}
    </>
  );
}

/* ---------------------------------------------------------------- Forms */

function FormFooter({
  form,
  label,
  icon,
  kind = 'primary',
  saving,
  onClose,
}: {
  form: string;
  label: string;
  icon: LucideIcon;
  kind?: 'primary' | 'danger';
  saving: boolean;
  onClose: () => void;
}) {
  return (
    <div className="flex justify-end gap-2.5 py-1">
      <Button kind="ghost" onClick={onClose}>
        Cancel
      </Button>
      <Button kind={kind} icon={icon} htmlType="submit" form={form} loading={saving}>
        {label}
      </Button>
    </div>
  );
}

/**
 * "Record payment": money received against an issued invoice. Part payments
 * are fine; more than is left is refused. Mounted only while open, so it
 * starts at what is left to pay and today.
 */
export function RecordPaymentPanel({
  invoice,
  onClose,
  onDone,
}: {
  invoice: Pick<Invoice, 'id' | 'number' | 'status' | 'total' | 'paid_amount' | 'customer'>;
  onClose: () => void;
  onDone: (amount: number) => void;
}) {
  const left = leftToPay(invoice);
  const [today] = useState(() => kigaliToday());
  const [draft, setDraft] = useState<PaymentDraft>(() => ({
    amount: left.toLocaleString('en-US'),
    method: 'bank',
    reference: '',
    received: today,
    note: '',
  }));
  const [problems, setProblems] = useState<PaymentProblems>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<PaymentDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const raw = draft.amount.replace(/[,\s]/g, '');
  const typed = /^\d+$/.test(raw) ? Number(raw) : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const checked = checkPayment(draft, left, today);
    setProblems(checked.problems);
    if (!checked.body) return;
    setFailure('');
    setSaving(true);
    try {
      await recordInvoicePayment(invoice.id, checked.body);
      onDone(checked.body.amount);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'The payment could not be recorded.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      title="Record payment"
      description={`Money ${invoice.customer.name} paid on ${invoice.number}. A part payment is fine; it cannot be more than is left to pay.`}
      footer={<FormFooter form="invoice-payment" label="Record payment" icon={Check} saving={saving} onClose={onClose} />}
    >
      <form id="invoice-payment" onSubmit={submit} noValidate className="flex flex-col gap-5.5">
        {failure ? <Banner tone="danger" title={failure} /> : null}
        <TextField
          label="Amount, RWF"
          value={draft.amount}
          onChange={(e) => set({ amount: e.target.value.replace(/[^\d,\s]/g, '') })}
          error={problems.amount}
          hint={`Left to pay: ${rwf(left)}`}
          inputMode="numeric"
          mono
          autoFocus
          autoComplete="off"
        />
        <div className="flex flex-col gap-2">
          <span id="invoice-payment-method" className="text-13 font-medium text-text-secondary">
            Received by
          </span>
          <Segmented
            aria-labelledby="invoice-payment-method"
            block
            value={draft.method}
            onChange={(v) => set({ method: v as PaymentMethod })}
            options={(Object.keys(METHOD) as PaymentMethod[]).map((m) => ({ value: m, label: METHOD[m] }))}
          />
        </div>
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
          <TextField
            label="Reference · optional"
            value={draft.reference}
            onChange={(e) => set({ reference: e.target.value })}
            hint="From the bank or MoMo receipt, or the cheque number"
            maxLength={REFERENCE_MAX}
            mono
            autoComplete="off"
          />
          <DateField label="Received on" value={draft.received} max={today} onChange={(received) => set({ received })} error={problems.received} />
        </div>
        <TextField label="Note · optional" value={draft.note} onChange={(e) => set({ note: e.target.value })} maxLength={NOTE_MAX} autoComplete="off" />
        <div className="flex flex-col gap-2.5 rounded-card bg-surface-muted p-4">
          <div className="flex justify-between text-14 text-text-secondary">
            <span>Left to pay now</span>
            <span className="font-mono">{rwf(left)}</span>
          </div>
          <div className="flex justify-between text-14 text-text-secondary">
            <span>This payment</span>
            <span className="font-mono text-success">−{rwf(Math.min(typed, left))}</span>
          </div>
          <div className="flex items-end justify-between border-t border-border pt-2.5">
            <span className="text-15 font-semibold text-text">Left after</span>
            <span className="font-mono text-20 font-semibold text-text">{rwf(Math.max(0, left - typed))}</span>
          </div>
        </div>
      </form>
    </SidePanel>
  );
}

/** A reason, for voiding an invoice or removing a payment. */
function ReasonPanel({
  id,
  title,
  description,
  label,
  icon,
  hint,
  fallback,
  onSubmit,
  onClose,
  onDone,
}: {
  id: string;
  title: string;
  description: string;
  label: string;
  icon: LucideIcon;
  hint: string;
  fallback: string;
  onSubmit: (reason: string) => Promise<unknown>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = checkReason(reason);
    setError(problem);
    if (problem) return;
    setFailure('');
    setSaving(true);
    try {
      await onSubmit(reason.trim());
      onDone();
    } catch (err) {
      setFailure(err instanceof Error ? err.message : fallback);
    } finally {
      setSaving(false);
    }
  };
  return (
    <SidePanel
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={<FormFooter form={id} label={label} icon={icon} kind="danger" saving={saving} onClose={onClose} />}
    >
      <form id={id} onSubmit={submit} noValidate className="flex flex-col gap-5.5">
        {failure ? <Banner tone="danger" title={failure} /> : null}
        <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} error={error} hint={hint} maxLength={REASON_MAX} autoFocus autoComplete="off" />
      </form>
    </SidePanel>
  );
}

/** "Void invoice": cancels a draft, or an issued invoice with no payments; its sales go back to not yet invoiced. */
export function VoidInvoicePanel({
  invoice,
  onClose,
  onDone,
}: {
  invoice: Pick<Invoice, 'id' | 'number' | 'sales_count'>;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <ReasonPanel
      id="invoice-void"
      title={`Void ${invoice.number}`}
      description={`It is cancelled and kept for the record. Its ${num(invoice.sales_count)} ${invoice.sales_count === 1 ? 'sale goes' : 'sales go'} back to not yet invoiced, ready for the next invoice.`}
      label="Void invoice"
      icon={Ban}
      hint="For example: wrong customer, or sales to check again."
      fallback="The invoice could not be voided."
      onSubmit={(reason) => voidInvoice(invoice.id, reason)}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

/** Takes a wrong payment off an invoice, with a reason for the record. */
export function RemovePaymentPanel({
  payment,
  invoice,
  onClose,
  onDone,
}: {
  payment: InvoicePayment;
  invoice: Pick<Invoice, 'number'>;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <ReasonPanel
      id="invoice-payment-remove"
      title="Remove this payment"
      description={`The payment of ${rwf(payment.amount)} received ${dayLabel(payment.received_on)} will no longer count on ${invoice.number}, and goes back into left to pay. Your reason is kept with the record.`}
      label="Remove payment"
      icon={Trash2}
      hint="For example: recorded twice, or on the wrong invoice."
      fallback="The payment could not be removed."
      onSubmit={(reason) => removeInvoicePayment(payment.id, reason)}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

/* ------------------------------------------------------- On a customer's page */

/** Invoices per page on a customer's page. */
const CUSTOMER_PAGE = 10;

/**
 * A customer's invoices, newest first, with "Create invoice now" for company
 * admins: a draft of every sale on account not yet invoiced. Shown for invoice
 * customers, and for a prepaid customer who still has invoices from before.
 */
export function CustomerInvoicesPanel({
  customer,
  canManage,
  onChanged,
}: {
  customer: { id: string; name: string; billing?: Billing | null; billing_period?: BillingPeriod | null };
  canManage: boolean;
  /** An invoice was made, issued, paid or voided: what the customer owes has moved. */
  onChanged: () => void;
}) {
  const [page, setPage] = useState(1);
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<{ key: string; data: InvoiceList } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const requestKey = JSON.stringify([customer.id, page, nonce]);
  useEffect(() => {
    let live = true;
    listInvoices({ customerId: customer.id, status: 'all', page, limit: CUSTOMER_PAGE })
      .then((data) => live && setResult({ key: requestKey, data }))
      .catch((err: Error) => live && setError({ key: requestKey, message: err.message }));
    return () => {
      live = false;
    };
  }, [customer.id, page, requestKey]);
  const failed = error?.key === requestKey;
  const loading = !failed && result?.key !== requestKey;
  const reload = () => setNonce((n) => n + 1);
  const invoiced = billingOf(customer) === 'invoice';
  const rows = result?.data.data ?? [];
  const total = result?.data.pagination.total ?? 0;
  const every = customer.billing_period ? PERIOD[customer.billing_period].every : 'period';

  if (!invoiced && (!result || total === 0) && !openId) return null;

  const create = async () => {
    if (creating) return;
    setCreating(true);
    setNotice(null);
    try {
      const row = await createInvoice(customer.id);
      setNotice({
        tone: 'success',
        title: `${row.number} is drafted: ${num(row.sales_count)} ${row.sales_count === 1 ? 'sale' : 'sales'}, ${rwf(row.total)}. Check it, then issue it.`,
      });
      setPage(1);
      reload();
      onChanged();
      setOpenId(row.id);
    } catch (err) {
      setNotice({ tone: 'warning', title: err instanceof Error ? err.message : 'The invoice could not be created.' });
    } finally {
      setCreating(false);
    }
  };

  return (
    <Panel
      title="Invoices"
      meta={invoiced ? `Sales on account are invoiced at the end of each ${every} · newest first` : 'From when they paid on invoice · newest first'}
      extra={canManage && invoiced ? <PanelLink label={creating ? 'Creating…' : 'Create invoice now'} onClick={create} /> : undefined}
      padded={false}
    >
      {notice ? (
        <div className="px-5 pt-4">
          <Banner tone={notice.tone} title={notice.title}>
            {notice.body}
          </Banner>
        </div>
      ) : null}
      {failed ? (
        <div className="p-5">
          <PanelError message="Invoices could not be loaded." onRetry={reload} />
        </div>
      ) : !result ? (
        <div className="p-5">
          <PanelSkeleton rows={3} />
        </div>
      ) : rows.length === 0 ? (
        <p className="m-0 px-5 py-8 text-center text-14 text-text-secondary">
          No invoices yet. Sales on account are invoiced at the end of each {every}
          {canManage ? ', or create one now.' : '.'}
        </p>
      ) : (
        <div className={cx('transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
          <InvoicesTable rows={rows} showCustomer={false} onOpen={(r) => setOpenId(r.id)} />
          <TableFooter count={rows.length} total={total} noun={['invoice', 'invoices']} page={page} pageSize={CUSTOMER_PAGE} onPage={setPage} busy={loading} />
        </div>
      )}
      {openId ? (
        <InvoicePanel
          invoiceId={openId}
          canManage={canManage}
          onClose={() => setOpenId(null)}
          onChanged={() => {
            reload();
            onChanged();
          }}
        />
      ) : null}
    </Panel>
  );
}
