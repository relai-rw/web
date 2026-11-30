'use client';

import { useState } from 'react';
import { Select } from 'antd';
import { Button } from '@/components/ui';
import { cx } from '@/lib/cx';
import { isSellableProduct, productName, unitForProduct, unitLabel } from '@/lib/product-types';
import { vatIn } from '@/lib/tax';
import { cents, setTaxType, taxTypeLabel, whole, type ProductTaxType, type TaxType } from './data';
import { cell, head } from './figures';

/** The rate each type carries, as the API sets it: the rate follows the type. */
export const TYPE_RATE: Record<TaxType, number> = { A: 0, B: 18, C: 0, D: 0 };

/** A sale of each product for the worked example: RWF 58,760 of gasoline holds RWF 8,963.39 at 18%. */
const EXAMPLE_TOTAL: Record<string, number> = { GASOLINE: 58760, DIESEL: 73175, EV_DC_FAST: 14630, EV_DC_ULTRA: 19456 };

/** "58,760 → VAT 8,963.39", or "14,630 → no VAT" for an exempt product. */
export function exampleText(product: string, rate: number): string {
  const total = EXAMPLE_TOTAL[product] ?? 10000;
  return rate > 0 ? `${whole(total)} → VAT ${cents(vatIn(total, rate))}` : `${whole(total)} → no VAT`;
}

/** "24 Nov 2026", or "Default" for a product nobody has changed. */
export function changedText(updatedAt: string | null): string {
  if (!updatedAt) return 'Default';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Kigali' }).format(new Date(updatedAt));
}

/**
 * The products sold today, each with its EBM tax type, which the platform
 * admin can change. A change is confirmed first: it applies to every new sale
 * at once, and past sales keep the tax they were recorded with.
 */
export function TaxTypesTable({ rows, onChanged }: { rows: ProductTaxType[]; onChanged: (row: ProductTaxType, message: string) => void }) {
  const [pending, setPending] = useState<{ product: string; from: TaxType; to: TaxType } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = rows.filter((r) => isSellableProduct(r.product_type));

  const confirm = async () => {
    if (!pending) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await setTaxType(pending.product, pending.to);
      onChanged(
        saved,
        `${productName(pending.product)} is now ${taxTypeLabel(pending.to, TYPE_RATE[pending.to])} for new sales. Past sales keep ${taxTypeLabel(pending.from, TYPE_RATE[pending.from])}.`,
      );
      setPending(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The tax type could not be changed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {pending ? (
        <div role="alertdialog" aria-label="Change the tax type" className="flex flex-wrap items-center gap-3 border-b border-border bg-warning-tint px-5 py-3">
          <p className="m-0 min-w-0 flex-1 text-13 text-text">
            Change {productName(pending.product)} from <strong>{taxTypeLabel(pending.from, TYPE_RATE[pending.from])}</strong> to{' '}
            <strong>{taxTypeLabel(pending.to, TYPE_RATE[pending.to])}</strong>? Every new sale takes it at once; past sales keep theirs.
            {error ? <span className="block text-danger">{error}</span> : null}
          </p>
          <div className="flex gap-2">
            <Button kind="ghost" onClick={() => setPending(null)} disabled={saving}>
              Cancel
            </Button>
            <Button kind="primary" loading={saving} onClick={confirm}>
              Change tax type
            </Button>
          </div>
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-200 border-collapse">
          <thead className="bg-surface-muted">
            <tr>
              {['Product', 'Unit', 'Tax type'].map((h) => (
                <th key={h} scope="col" className={head}>
                  {h}
                </th>
              ))}
              <th scope="col" className={cx(head, 'text-right')}>
                VAT rate
              </th>
              <th scope="col" className={cx(head, 'text-right')}>
                Example
              </th>
              <th scope="col" className={head}>
                Changed
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const value = pending?.product === r.product_type ? pending.to : r.tax_type;
              return (
                <tr key={r.product_type}>
                  <th scope="row" className={cx(cell, 'text-left text-14 font-normal whitespace-nowrap text-text')}>
                    {productName(r.product_type)}
                  </th>
                  <td className={cx(cell, 'font-mono text-13 text-text')}>{unitLabel(unitForProduct(r.product_type))}</td>
                  <td className={cell}>
                    <Select<TaxType>
                      aria-label={`Tax type of ${productName(r.product_type)}`}
                      value={value}
                      size="small"
                      className="w-28"
                      disabled={saving}
                      onChange={(to) => {
                        setError(null);
                        setPending(to === r.tax_type ? null : { product: r.product_type, from: r.tax_type, to });
                      }}
                      options={(['A', 'B', 'C', 'D'] as TaxType[]).map((t) => ({ value: t, label: taxTypeLabel(t, TYPE_RATE[t]) }))}
                    />
                  </td>
                  <td className={cx(cell, 'text-right font-mono text-13 text-text')}>{r.tax_rate > 0 ? `${r.tax_rate}%` : '0%'}</td>
                  <td className={cx(cell, 'text-right font-mono text-13 whitespace-nowrap text-text')}>{exampleText(r.product_type, r.tax_rate)}</td>
                  <td className={cx(cell, 'text-14 whitespace-nowrap text-text-secondary')}>{changedText(r.updated_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="m-0 border-t border-border px-5 py-3 text-13 text-text-secondary">
        Prices include VAT, so VAT = total × rate ÷ (100 + rate), to two decimals, as RRA’s EBM computes it. Only the platform admin can change a
        tax type; every change is in the audit log.
      </p>
    </>
  );
}
