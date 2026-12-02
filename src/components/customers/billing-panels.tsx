'use client';

import { useState, type FormEvent } from 'react';
import { Check, ReceiptText } from 'lucide-react';
import { Banner, Button, Panel, SidePanel } from '@/components/ui';
import { rwf } from '@/components/overview/panels';
import { cx } from '@/lib/cx';
import {
  billingDraftOf,
  billingOf,
  billingTag,
  blockedMessage,
  checkBilling,
  creditWords,
  dayWords,
  termsWords,
  type BillingDraft,
  type BillingProblems,
} from './billing';
import { BillingFields } from './billing-fields';
import { updateCustomer, type Customer } from './types';
import { PanelLink } from './views';

/* ---------------------------------------------------------------- Panel */

const row = 'flex items-center justify-between gap-3 py-2.5';
const label = 'text-14 text-text-secondary';
const figure = 'm-0 text-right font-mono text-13 font-medium text-text';
const words = 'm-0 text-right text-14 font-medium text-text';

/**
 * How the customer pays, on their page. An invoice customer's terms, then what
 * they owe: not yet invoiced, unpaid on invoices and the overdue part of it,
 * and the credit left.
 */
export function BillingPanel({
  customer,
  canManage,
  onEdit,
}: {
  customer: Pick<Customer, 'balance' | 'billing' | 'billing_period' | 'payment_terms_days' | 'credit_limit' | 'stop_when_overdue' | 'account'>;
  canManage: boolean;
  onEdit: () => void;
}) {
  const invoice = billingOf(customer) === 'invoice';
  const a = customer.account ?? null;
  const terms: Array<[string, string]> = invoice
    ? [
        ['How they pay', billingTag(customer)],
        ['Payment terms', termsWords(customer.payment_terms_days)],
        ['Credit limit', creditWords(customer.credit_limit)],
        ['When an invoice is overdue', customer.stop_when_overdue === false ? 'Sales on account continue' : 'Sales on account stop'],
      ]
    : [['How they pay', 'Prepaid balance']];
  return (
    <Panel title="Billing" extra={canManage ? <PanelLink label="Edit billing" onClick={onEdit} /> : undefined} padded={false}>
      <dl className="m-0 flex flex-col px-5 py-1.5">
        {terms.map(([k, v], i) => (
          <div key={k} className={cx(row, i > 0 && 'border-t border-border')}>
            <dt className={label}>{k}</dt>
            <dd className={k === 'Credit limit' && customer.credit_limit != null ? figure : words}>{v}</dd>
          </div>
        ))}
      </dl>
      {!invoice ? (
        <p className="m-0 border-t border-border px-5 py-3 text-13 text-text-secondary">Sales are paid from the balance, topped up in advance.</p>
      ) : a ? (
        <>
          <h3 className="m-0 border-t border-border px-5 pt-3.5 type-overline text-text-muted">Owed now</h3>
          <dl className="m-0 flex flex-col px-5 pb-1.5">
            <div className={row}>
              <dt className={label}>Not yet invoiced</dt>
              <dd className={figure}>{rwf(a.unbilled)}</dd>
            </div>
            <div className={cx(row, 'border-t border-border')}>
              <dt className={label}>Unpaid on invoices</dt>
              <dd className={figure}>{rwf(a.invoiced_unpaid)}</dd>
            </div>
            <div className={cx(row, 'border-t border-border')}>
              <dt className={cx(label, 'pl-3')}>
                Of which overdue
                {a.overdue > 0 && a.oldest_due ? <span className="block text-12 text-text-muted">Due {dayWords(a.oldest_due)}</span> : null}
              </dt>
              <dd className={cx(figure, a.overdue > 0 && 'text-danger')}>{rwf(a.overdue)}</dd>
            </div>
            <div className={cx(row, 'border-t border-border')}>
              <dt className="text-14 font-semibold text-text">Owed in total</dt>
              <dd className={cx(figure, 'text-14 font-semibold')}>{rwf(a.owed)}</dd>
            </div>
            <div className={cx(row, 'border-t border-border')}>
              <dt className={label}>Credit left</dt>
              {a.credit_left === null ? (
                <dd className={words}>No limit</dd>
              ) : a.credit_left < 0 ? (
                <dd className={cx(figure, 'text-danger')}>Over by {rwf(-a.credit_left)}</dd>
              ) : (
                <dd className={cx(figure, a.credit_left === 0 && 'text-danger')}>{rwf(a.credit_left)}</dd>
              )}
            </div>
            {customer.balance > 0 ? (
              <div className={cx(row, 'border-t border-border')}>
                <dt className={label}>Prepaid balance left</dt>
                <dd className={figure}>{rwf(customer.balance)}</dd>
              </div>
            ) : null}
          </dl>
        </>
      ) : null}
    </Panel>
  );
}

/** At the top of an invoice customer's page while sales on account are refused, saying why. */
export function AccountBlockedBanner({ customer }: { customer: Pick<Customer, 'account' | 'credit_limit'> }) {
  const m = blockedMessage(customer.account, customer.credit_limit);
  if (!m) return null;
  return (
    <Banner tone="danger" title={m.title}>
      {m.body}
    </Banner>
  );
}

/* ----------------------------------------------------------------- Edit */

/**
 * "Edit billing": Prepaid or Invoice, and the invoice terms. Switching back to
 * prepaid is refused while sales on account are not invoiced; the API says so
 * and the panel shows it. Mounted only while open.
 */
export function EditBillingPanel({
  customer,
  onClose,
  onDone,
}: {
  customer: Customer;
  onClose: () => void;
  onDone: (c: Customer) => void;
}) {
  const [draft, setDraft] = useState<BillingDraft>(() => billingDraftOf(customer));
  const [problems, setProblems] = useState<BillingProblems>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const wasInvoice = billingOf(customer) === 'invoice';
  const unbilled = customer.account?.unbilled ?? 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const checked = checkBilling(draft);
    setProblems(checked.problems);
    if (!checked.body) return;
    setFailure('');
    setSaving(true);
    try {
      onDone(await updateCustomer(customer.id, checked.body));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'The billing could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      title="Edit billing"
      description={`How ${customer.name} pays for fuel and charging. A change applies from the next sale.`}
      footer={
        <div className="flex justify-end gap-2.5 py-1">
          <Button kind="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary" icon={Check} htmlType="submit" form="edit-billing" loading={saving}>
            Save billing
          </Button>
        </div>
      }
    >
      <form id="edit-billing" onSubmit={submit} noValidate className="flex flex-col gap-5.5">
        {failure ? <Banner tone="danger" title={failure} /> : null}
        <BillingFields
          idPrefix="edit-billing"
          draft={draft}
          onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
          problems={problems}
        />
        {wasInvoice && draft.billing === 'prepaid' && unbilled > 0 ? (
          <Banner tone="warning" icon={ReceiptText} title={`${rwf(unbilled)} of sales on account are not invoiced yet`}>
            Create an invoice for them on this page first, then switch to prepaid.
          </Banner>
        ) : null}
      </form>
    </SidePanel>
  );
}
