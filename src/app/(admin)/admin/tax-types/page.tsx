'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banner, PageHeader, Panel } from '@/components/ui';
import { PanelError, PanelSkeleton } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { getTaxTypes } from '@/components/tax/data';
import { TaxTypesTable } from '@/components/tax/tax-types';

/** Platform · Tax types: the EBM tax type of each product, for every new sale. Platform admins only. */
export default function TaxTypesPage() {
  const router = useRouter();
  const types = usePolled('tax-types', getTaxTypes, 300_000);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <>
      <PageHeader title="Tax types" description="Platform · the EBM tax type of each product, used for every new sale" />
      <Banner
        tone="info"
        title="A change applies to new sales only"
        action={{ label: 'Audit log', onClick: () => router.push('/admin/audit') }}
      >
        Past sales keep the tax type and VAT they were recorded with, and each station registers the product with RRA again
        with its next sale.
      </Banner>
      {notice ? <Banner tone="success" title={notice} /> : null}
      <Panel title="Products" meta="RRA EBM 2.1 tax types: A exempt, B 18%, C, D" padded={false}>
        {types.error && !types.data ? (
          <div className="p-5">
            <PanelError message="The tax types could not be loaded." onRetry={types.reload} />
          </div>
        ) : !types.data ? (
          <div className="p-5">
            <PanelSkeleton rows={4} />
          </div>
        ) : (
          <TaxTypesTable
            rows={types.data}
            onChanged={(_, message) => {
              setNotice(message);
              types.reload();
            }}
          />
        )}
      </Panel>
    </>
  );
}
