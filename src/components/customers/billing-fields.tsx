'use client';

import { CloudOff } from 'lucide-react';
import { Banner, Segmented, TextField, Toggle, focusRing } from '@/components/ui';
import { cx } from '@/lib/cx';
import { PERIOD, TERM_PICKS, type BillingDraft, type BillingProblems } from './billing';
import type { Billing, BillingPeriod } from './types';

/* ---------------------------------------------------------------- Fields */

/**
 * How a customer pays, for the add and edit forms: Prepaid or Invoice, and for
 * Invoice the period, payment terms, credit limit and what an overdue invoice
 * does. Company admins only.
 */
export function BillingFields({
  idPrefix,
  draft,
  onChange,
  problems,
}: {
  idPrefix: string;
  draft: BillingDraft;
  onChange: (patch: Partial<BillingDraft>) => void;
  problems: BillingProblems;
}) {
  const invoice = draft.billing === 'invoice';
  return (
    <div className="flex flex-col gap-5.5">
      <div className="flex flex-col gap-2">
        <span id={`${idPrefix}-billing`} className="text-13 font-medium text-text-secondary">
          How they pay
        </span>
        <Segmented
          aria-labelledby={`${idPrefix}-billing`}
          block
          value={draft.billing}
          onChange={(v) => onChange({ billing: v as Billing })}
          options={[
            { value: 'prepaid', label: 'Prepaid' },
            { value: 'invoice', label: 'Invoice' },
          ]}
        />
        <p className="m-0 text-12 text-text-muted">
          {invoice
            ? 'Sales go on account at any of your stations, and are invoiced at the end of each week or month.'
            : 'They pay in advance. Sales are taken from the balance their cards share.'}
        </p>
      </div>
      {invoice ? (
        <>
          <div className="flex flex-col gap-2">
            <span id={`${idPrefix}-period`} className="text-13 font-medium text-text-secondary">
              Invoice every
            </span>
            <Segmented
              aria-labelledby={`${idPrefix}-period`}
              block
              value={draft.period}
              onChange={(v) => onChange({ period: v as BillingPeriod })}
              options={(Object.keys(PERIOD) as BillingPeriod[]).map((p) => ({ value: p, label: PERIOD[p].label }))}
            />
          </div>
          <div className="flex flex-col gap-2">
            <TextField
              id={`${idPrefix}-terms`}
              label="Payment terms, days"
              value={draft.terms}
              onChange={(e) => onChange({ terms: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })}
              error={problems.terms}
              hint="Days after the invoice is issued that it is due, from 0 to 120."
              inputMode="numeric"
              mono
              autoComplete="off"
            />
            <div role="group" aria-label="Common payment terms" className="flex flex-wrap gap-2">
              {TERM_PICKS.map((d) => {
                const on = draft.terms === String(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onChange({ terms: String(d) })}
                    className={cx(
                      'cursor-pointer rounded-chip border px-2.5 py-1 text-13 font-medium',
                      on ? 'border-primary bg-primary text-on-primary' : 'border-border-strong bg-surface text-text hover:bg-surface-muted',
                      focusRing,
                    )}
                  >
                    {d} days
                  </button>
                );
              })}
            </div>
          </div>
          <TextField
            id={`${idPrefix}-limit`}
            label="Credit limit, RWF · optional"
            value={draft.limit}
            onChange={(e) => onChange({ limit: e.target.value.replace(/[^\d,\s]/g, '') })}
            error={problems.limit}
            hint="Sales on account are refused once they would take what is owed past this. Leave empty for no limit."
            inputMode="numeric"
            mono
            autoComplete="off"
          />
          <Toggle
            label="Stop sales on account while an invoice is overdue"
            checked={draft.stopWhenOverdue}
            onChange={(checked) => onChange({ stopWhenOverdue: checked })}
          />
          <Banner tone="info" icon={CloudOff} title="Sales without internet are always kept">
            The fuel is already in the tank, so a sale made offline is kept even past these limits. It is flagged for a manager.
          </Banner>
        </>
      ) : null}
    </div>
  );
}
