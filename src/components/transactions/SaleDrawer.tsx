'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { Drawer, Input } from 'antd';
import { Check, Flag, FlagOff, Undo2, Zap } from 'lucide-react';
import api from '@/lib/api';
import { Banner, Button, StatusChip, focusRing, type StatusTone } from '@/components/ui';
import { rwf } from '@/components/overview/panels';
import { cx } from '@/lib/cx';
import { rwfExact, saleTax, taxLabel } from '@/lib/tax';
import { formatMeter, pointLabel, productName } from '@/lib/product-types';
import { PAY, PAY_DOT } from './pay';

export interface Sale {
  id: string;
  timestamp: string;
  quantity: number;
  unit: string;
  unit_price: number;
  product_type: string;
  total_amount: number;
  payment_method: string;
  vehicle_plate: string | null;
  customer_phone: string | null;
  sale_status: 'pending' | 'locked' | 'voided';
  is_flagged: boolean | null;
  flag_reason: string | null;
  is_offline: boolean | null;
  synced_at: string | null;
  created_at: string;
  voided_at: string | null;
  void_reason: string | null;
  users?: { id: string; name: string | null } | null;
  /** A connector of an OCPP charger also carries its charger, to read "Charger 8 · connector 2". */
  pumps?: { pump_number: number; product_type?: string; charger_name?: string | null; ocpp_connector_id?: number | null } | null;
  /** Set on sales with a membership card or a voucher. */
  list_unit_price?: number | null;
  discount_amount?: number | null;
  prepaid_amount?: number | null;
  other_amount?: number | null;
  other_method?: string | null;
  customers?: { id: string; name: string } | null;
  customer_cards?: { id: string; number: number; vehicle_plate: string | null } | null;
  vouchers?: { id: string; code: string } | null;
  /** EBM tax type, rate and VAT recorded with the sale (prices include VAT). */
  tax_type?: string | null;
  tax_rate?: number | string | null;
  vat_amount?: number | string | null;
  /** A sale on account (INVOICE): the invoice it is on, or null until it is invoiced. */
  invoice_id?: string | null;
  /** A sale paid by bank cheque (CHEQUE): the cheque's number and its bank. Null otherwise; absent on older responses. */
  cheque_number?: string | null;
  cheque_bank?: string | null;
  /** A charger sale: the charge it paid for, with kWh and amount from the charger's meter. Null for a pump sale. */
  charging_session_id?: string | null;
}

/**
 * One sale by its id, looked up among the station's sales made within a
 * minute of `at`, as the API lists sales but does not read one by id. Null
 * when it is not there.
 */
export async function findSale(stationId: string, id: string, at: string): Promise<Sale | null> {
  const t = Date.parse(at);
  const r = await api.get('/transactions', {
    params: {
      station_id: stationId,
      from: new Date(t - 60_000).toISOString(),
      to: new Date(t + 60_000).toISOString(),
      include_voided: true,
      page: 1,
      limit: 100,
    },
  });
  return ((r.data as { data?: Sale[] }).data ?? []).find((s) => s.id === id) ?? null;
}

/** The table's status words. */
export const STATUS: Record<Sale['sale_status'], { label: string; tone: StatusTone; title: string }> = {
  pending: { label: 'Pending', tone: 'warning', title: 'Saved under 2 minutes ago: the attendant can still undo it' },
  locked: { label: 'Synced', tone: 'success', title: 'Saved and locked' },
  voided: { label: 'Voided', tone: 'neutral', title: 'Undone by the attendant; kept for the record' },
};

/** The drawer's, as the design words a locked sale: Completed. */
const DRAWER_STATUS: Record<Sale['sale_status'], { label: string; tone: StatusTone; icon?: typeof Check }> = {
  pending: { label: 'Pending', tone: 'warning' },
  locked: { label: 'Completed', tone: 'success', icon: Check },
  voided: { label: 'Voided', tone: 'neutral' },
};

/** "Fri 20 Nov, 14:02", in Kigali. */
export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kigali',
  }).format(new Date(iso));

const plain = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** A card's discount per litre or kWh, "20 RWF/L": the list price less the price paid. */
export function discountPerUnit(sale: Pick<Sale, 'list_unit_price' | 'unit_price' | 'discount_amount' | 'quantity' | 'unit'>): string | null {
  const unit = sale.unit === 'KWH' ? 'kWh' : 'L';
  const byPrice = sale.list_unit_price != null ? Number(sale.list_unit_price) - Number(sale.unit_price) : NaN;
  const per = byPrice > 0 ? byPrice : Number(sale.quantity) > 0 ? Number(sale.discount_amount ?? 0) / Number(sale.quantity) : 0;
  return per > 0 ? `${plain(Math.round(per * 100) / 100)} RWF/${unit}` : null;
}

/**
 * One sale, as the "Transactions · Sale with card" frame lays it out: the date and
 * station under the title, the amount and status, a row per detail with a rule
 * under each, how it was paid, and Close and Flag for review at the foot. VAT,
 * plate and when it reached the server are newer than the design and use its rows.
 */
export function SaleDrawer({
  sale,
  stationName,
  canFlag,
  focusFlag = false,
  onClose,
  onChanged,
  onOpenCharge,
}: {
  sale: Sale | null;
  /** The station the list is for, for the subtitle. */
  stationName?: string | null;
  /** Company admins and managers flag; the platform admin only sees the flag. */
  canFlag: boolean;
  /** Opened from the row menu's "Flag for review": the flag form is open, the cursor in its reason. */
  focusFlag?: boolean;
  onClose: () => void;
  onChanged: (s: Sale) => void;
  /** A charger sale: opens the charge it paid for. */
  onOpenCharge?: () => void;
}) {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [flagging, setFlagging] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  const [lastFocus, setLastFocus] = useState(focusFlag);
  if ((sale?.id ?? null) !== lastId || focusFlag !== lastFocus) {
    setLastId(sale?.id ?? null);
    setLastFocus(focusFlag);
    setReason(sale?.flag_reason ?? '');
    setProblem('');
    setFlagging(focusFlag);
  }
  if (!sale) return <Drawer open={false} onClose={onClose} />;

  const flag = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) {
      setProblem('Give a reason of at least 5 characters, so the next person knows what to check.');
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/transactions/${sale.id}/flag`, { reason: reason.trim() });
      setFlagging(false);
      onChanged({ ...sale, is_flagged: true, flag_reason: reason.trim() });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'The flag could not be saved.');
    } finally {
      setSaving(false);
    }
  };
  const unflag = async () => {
    setSaving(true);
    try {
      await api.delete(`/transactions/${sale.id}/flag`);
      onChanged({ ...sale, is_flagged: false, flag_reason: null });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'The flag could not be removed.');
    } finally {
      setSaving(false);
    }
  };

  const st = DRAWER_STATUS[sale.sale_status];
  const per = sale.unit === 'KWH' ? 'kWh' : 'litre';
  const discount = Number(sale.discount_amount ?? 0);
  const tax = saleTax(sale);
  const prepaid = Number(sale.prepaid_amount ?? 0);
  const other = Number(sale.other_amount ?? 0) > 0 && sale.other_method ? sale.other_method : null;
  const phone = sale.customer_phone;
  const split: Array<[string, number]> =
    sale.payment_method === 'ACCOUNT' || sale.payment_method === 'VOUCHER'
      ? [[sale.payment_method, prepaid], ...(other ? ([[other, Number(sale.other_amount)]] as Array<[string, number]>) : [])]
      : [];
  // Only a sale still within the attendant's two minutes can be undone; its balance part goes back.
  const refundsBalance = sale.sale_status === 'pending' && sale.payment_method === 'ACCOUNT' && prepaid > 0;
  const cardPlate = sale.customer_cards?.vehicle_plate ?? null;
  const momoPhoneShown = phone && (sale.payment_method === 'MOMO' || other === 'MOMO');
  const perUnit = sale.customer_cards && !sale.vouchers ? discountPerUnit(sale) : null;

  const mono = (key: string, text: ReactNode, className?: string) => (
    <span key={key} className={cx('font-mono text-13', className)}>
      {text}
    </span>
  );
  const rows: Array<[string, ReactNode]> = [
    [
      'Pump',
      sale.pumps ? `${pointLabel(sale.pumps.pump_number, sale.product_type, sale.pumps)} · ${productName(sale.product_type)}` : productName(sale.product_type),
    ],
    ...(sale.charging_session_id
      ? ([
          [
            'From a charge',
            onOpenCharge ? (
              <button
                key="charge"
                type="button"
                onClick={onOpenCharge}
                className={cx(
                  'inline-flex cursor-pointer items-center gap-1 rounded-badge border-0 bg-transparent p-0 text-14 font-medium text-link hover:underline',
                  focusRing,
                )}
              >
                <Zap size={14} aria-hidden />
                Open the session
              </button>
            ) : (
              'kWh and amount from the charger'
            ),
          ],
        ] as Array<[string, ReactNode]>)
      : []),
    ['Quantity', mono('q', formatMeter(sale.quantity, sale.unit))],
    discount > 0
      ? ['List price', mono('lp', `${rwf(Number(sale.list_unit_price ?? sale.unit_price))} per ${per}`)]
      : ['Price', mono('p', `${rwf(sale.unit_price)} per ${per}`)],
    ...(sale.customers
      ? ([
          [
            'Customer',
            <Link key="c" href={`/customers/${sale.customers.id}`} className="text-link no-underline hover:underline">
              {sale.customers.name}
            </Link>,
          ],
        ] as Array<[string, ReactNode]>)
      : []),
    ...(sale.customer_cards
      ? ([
          [
            'Card',
            mono('k', `··· ${String(sale.customer_cards.number).padStart(4, '0')}${cardPlate ? ` · ${cardPlate}` : ''}`),
          ],
        ] as Array<[string, ReactNode]>)
      : []),
    ...(sale.vouchers ? ([['Voucher', mono('v', sale.vouchers.code)]] as Array<[string, ReactNode]>) : []),
    ...(discount > 0
      ? ([
          [
            sale.vouchers ? 'Promo discount' : 'Card discount',
            mono('d', `−${rwf(discount)}${perUnit ? ` · ${perUnit}` : ''}`, 'text-success'),
          ],
        ] as Array<[string, ReactNode]>)
      : []),
    [`VAT · ${taxLabel(tax.type, tax.rate)}`, mono('vat', rwfExact(tax.vat))],
    ['Excl. VAT', mono('ex', rwfExact(tax.exclVat))],
    ...(split.length
      ? []
      : ([
          ['Payment', `${PAY[sale.payment_method] ?? sale.payment_method}${sale.payment_method === 'MOMO' && phone ? ` · ${phone}` : ''}`],
        ] as Array<[string, ReactNode]>)),
    ...(sale.payment_method === 'CHEQUE'
      ? ([
          ['Cheque number', sale.cheque_number ? mono('cq', sale.cheque_number) : 'Not recorded'],
          ['Bank', sale.cheque_bank || 'Not recorded'],
        ] as Array<[string, ReactNode]>)
      : []),
    ...(sale.payment_method === 'INVOICE'
      ? ([
          [
            'Invoice',
            sale.invoice_id ? (
              <Link key="inv" href={`/invoices?invoice=${encodeURIComponent(sale.invoice_id)}`} className="text-link no-underline hover:underline">
                Open the invoice
              </Link>
            ) : (
              'Not invoiced yet'
            ),
          ],
        ] as Array<[string, ReactNode]>)
      : []),
    ['Attendant', sale.users?.name ?? '—'],
    ...(sale.vehicle_plate && sale.vehicle_plate !== cardPlate
      ? ([['Plate', mono('pl', sale.vehicle_plate)]] as Array<[string, ReactNode]>)
      : !sale.vehicle_plate && !cardPlate
        ? ([['Plate', '—']] as Array<[string, ReactNode]>)
        : []),
    ...(phone && !momoPhoneShown ? ([['Customer phone', mono('ph', phone)]] as Array<[string, ReactNode]>) : []),
    ['Recorded', sale.is_offline ? `Offline on the phone, received ${dateTime(sale.created_at)}` : `Received ${dateTime(sale.created_at)}`],
  ];

  // The design's outlined footer button; the shared footer style makes default buttons ghosts.
  const outlined = 'border-border-strong! bg-surface! text-text! hover:bg-surface-muted!';
  // Keys keep "Flag for review" and the form's submit button apart, so the click that
  // opens the form does not land on a submit button and send it empty.
  const footer = (
    <div className="flex justify-end gap-2.5 py-1">
      {flagging ? (
        <>
          <Button
            key="cancel"
            kind="ghost"
            onClick={() => {
              setFlagging(false);
              setProblem('');
            }}
          >
            Cancel
          </Button>
          <Button key="submit" kind="primary" icon={Flag} htmlType="submit" form="flag-sale" loading={saving}>
            Flag for review
          </Button>
        </>
      ) : (
        <>
          <Button key="close" kind="ghost" onClick={onClose}>
            Close
          </Button>
          {canFlag && sale.is_flagged ? (
            <Button key="unflag" icon={FlagOff} onClick={unflag} loading={saving} className={outlined}>
              Remove flag
            </Button>
          ) : canFlag ? (
            <Button key="flag" icon={Flag} onClick={() => setFlagging(true)} className={outlined}>
              Flag for review
            </Button>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <Drawer
      open
      onClose={onClose}
      size={460}
      title={
        <span className="flex flex-col gap-1">
          <span>Sale</span>
          <span className="text-14 leading-snug font-normal tracking-normal text-text-secondary">
            {dateTime(sale.timestamp)}
            {stationName ? ` · ${stationName}` : ''}
          </span>
        </span>
      }
      footer={footer}
    >
      {/* px-1: the body's edge on the header's 28px, as designed. */}
      <div className="flex flex-col gap-5 px-1">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-28 font-medium tracking-n20 text-text">{rwf(sale.total_amount)}</span>
          <StatusChip tone={st.tone} icon={st.icon}>
            {st.label}
          </StatusChip>
        </div>
        {sale.sale_status === 'voided' ? (
          <Banner tone="info" title="Undone by the attendant">
            {sale.void_reason ? `Reason: ${sale.void_reason}. ` : ''}It no longer counts towards any total, and is kept
            here for the record.
          </Banner>
        ) : null}
        <dl className="m-0 flex flex-col">
          {rows.map(([k, v], i) => (
            <div
              key={k}
              className={cx('flex items-baseline justify-between gap-6 py-2.5', i < rows.length - 1 && 'border-b border-border')}
            >
              <dt className="shrink-0 text-14 text-text-secondary">{k}</dt>
              <dd className="m-0 min-w-0 text-right text-14 font-medium text-text">{v}</dd>
            </div>
          ))}
        </dl>
        {split.length ? (
          <div className="flex flex-col gap-2.5 rounded-card bg-surface-muted p-4">
            <p className="m-0 text-14 font-semibold text-text">{split.length > 1 ? 'Paid two ways' : 'Paid in advance'}</p>
            {split.map(([m, amount]) => (
              <div key={m} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-14 text-text">
                  <span aria-hidden className={cx('size-2 rounded-full', PAY_DOT[m])} />
                  {PAY[m] ?? m}
                  {m === 'MOMO' && phone ? ` · ${phone}` : ''}
                </span>
                <span className="font-mono text-13 font-medium text-text">{rwf(amount)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-border pt-2.5">
              <span className="text-14 font-semibold text-text">Total</span>
              <span className="font-mono text-14 font-semibold text-text">{rwf(sale.total_amount)}</span>
            </div>
          </div>
        ) : null}
        {refundsBalance ? (
          <Banner tone="info" icon={Undo2} title="Undoing this sale refunds the balance">
            {rwf(prepaid)} goes back on {sale.customers ? `${sale.customers.name}'s` : 'the customer’s'} balance.
            {other ? ` Give back the ${PAY[other] ?? other} part as you normally would.` : ''}
          </Banner>
        ) : null}
        {sale.is_flagged ? (
          <div className="flex flex-col gap-2 rounded-control bg-danger-tint p-4">
            <p className="m-0 flex items-center gap-2 text-14 font-semibold text-danger">
              <Flag size={16} aria-hidden /> Flagged for review
            </p>
            <p className="m-0 text-14 text-text">{sale.flag_reason ?? 'No reason recorded.'}</p>
          </div>
        ) : null}
        {flagging && canFlag && !sale.is_flagged ? (
          <form id="flag-sale" onSubmit={flag} noValidate className="flex flex-col gap-2">
            <label htmlFor="flag-reason" className="text-13 font-medium text-text-secondary">
              Why flag this sale
            </label>
            <Input.TextArea
              id="flag-reason"
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="What looks wrong: the amount, the pump, the payment…"
              autoSize={{ minRows: 2, maxRows: 5 }}
              maxLength={500}
              status={problem ? 'error' : undefined}
              aria-invalid={problem ? true : undefined}
              aria-describedby="flag-note"
            />
            <p id="flag-note" className={cx('m-0 text-12', problem ? 'text-danger' : 'text-text-muted')}>
              {problem || 'It stays on the sale, in red, until someone removes the flag.'}
            </p>
          </form>
        ) : problem ? (
          <p className="m-0 text-12 text-danger">{problem}</p>
        ) : null}
      </div>
    </Drawer>
  );
}
