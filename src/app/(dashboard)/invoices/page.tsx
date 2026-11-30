'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CalendarX2, FilePen, Receipt, SearchX, Wallet } from 'lucide-react';
import { Button, EmptyState, KpiTile, PageHeader, Segmented, TableCard, TableFooter } from '@/components/ui';
import { PanelError, PanelSkeleton, num } from '@/components/overview/panels';
import { FILTERS, isInvoiceFilter, listInvoices, type InvoiceFilter, type InvoiceList } from '@/components/invoices/data';
import { InvoicePanel, InvoicesTable } from '@/components/invoices/views';
import { cx } from '@/lib/cx';
import { useAuthStore } from '@/store/auth-store';
import { useStationStore } from '@/store/station-store';

/** Rows per page: the API's default. */
const PAGE = 20;

export default function InvoicesPage() {
  return (
    <Suspense>
      <InvoicesView />
    </Suspense>
  );
}

/** What an empty list says, per filter. */
const EMPTY: Record<InvoiceFilter, { title: string; body: string }> = {
  open: { title: 'No open invoices', body: 'Drafts to check and invoices not yet paid show here.' },
  draft: { title: 'No drafts to check', body: 'Drafts are made at the end of each week or month, for every customer who pays on invoice.' },
  issued: { title: 'No issued invoices', body: 'Invoices that are issued and not yet paid show here.' },
  overdue: { title: 'Nothing overdue', body: 'Every issued invoice is paid or still within its payment terms.' },
  paid: { title: 'No paid invoices', body: 'Invoices show here once their payments add up to the total.' },
  void: { title: 'No void invoices', body: 'A voided invoice is kept here for the record.' },
  all: { title: 'No invoices yet', body: '' },
};

/**
 * Invoices for customers who pay on account, across the company's stations:
 * what is outstanding and overdue, drafts to check, and each invoice in a side
 * panel. Station managers read; company admins issue, record payments and void.
 */
function InvoicesView() {
  const params = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const canManage = user?.role === 'ADMIN';
  const currentStation = useStationStore((s) => s.currentStation);
  // The platform admin reads a company's invoices by naming it.
  const companyId = user?.role === 'SUPERADMIN' ? (user.companyId ?? currentStation?.companyId) : undefined;

  const [status, setStatus] = useState<InvoiceFilter>(() => {
    const s = params.get('status');
    return isInvoiceFilter(s) ? s : 'open';
  });
  const [page, setPage] = useState(1);
  // A link from a sale or a notification opens its invoice.
  const [openId, setOpenId] = useState<string | null>(() => params.get('invoice'));

  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<{ key: string; data: InvoiceList } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const requestKey = JSON.stringify([status, page, companyId, nonce]);
  useEffect(() => {
    let live = true;
    listInvoices({ status, page, limit: PAGE, companyId })
      .then((data) => live && setResult({ key: requestKey, data }))
      .catch((err: Error) => live && setError({ key: requestKey, message: err.message }));
    return () => {
      live = false;
    };
  }, [status, page, companyId, requestKey]);
  const failed = error?.key === requestKey;
  const loading = !failed && result?.key !== requestKey;
  const reload = () => setNonce((n) => n + 1);

  const shown = result?.data ?? null;
  const rows = shown?.data ?? [];
  const total = shown?.pagination.total ?? 0;
  const t = shown?.totals;
  const choose = (s: InvoiceFilter) => {
    setStatus(s);
    setPage(1);
  };
  const empty = EMPTY[status];

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Sales on account, invoiced weekly or monthly to customers who pay on invoice · times in Kigali"
        actions={
          <div className="max-w-full overflow-x-auto">
            <Segmented<InvoiceFilter> aria-label="Show invoices" value={status} onChange={choose} options={FILTERS} />
          </div>
        }
      />

      <section aria-label="Key figures" className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <KpiTile
          label="Outstanding"
          icon={Wallet}
          prefix="RWF"
          value={t ? num(t.outstanding) : '…'}
          delta={{ text: 'Left to pay on issued invoices', direction: 'flat' }}
        />
        <KpiTile
          label="Overdue"
          icon={CalendarX2}
          prefix="RWF"
          value={t ? num(t.overdue) : '…'}
          valueTone={t && t.overdue > 0 ? 'danger' : undefined}
          delta={{
            text: !t ? '…' : t.overdue_count ? `${num(t.overdue_count)} ${t.overdue_count === 1 ? 'invoice' : 'invoices'} past the due date` : 'Nothing past the due date',
            direction: 'flat',
          }}
        />
        <KpiTile
          label="Drafts to check"
          icon={FilePen}
          value={t ? num(t.drafts) : '…'}
          delta={{ text: canManage ? 'Check each one, then issue it' : 'A company admin checks and issues them', direction: 'flat' }}
        />
      </section>

      <TableCard label="Invoices">
        {failed ? (
          <div className="p-5">
            <PanelError message="Invoices could not be loaded." onRetry={reload} />
          </div>
        ) : !shown ? (
          <div className="p-5">
            <PanelSkeleton rows={6} />
          </div>
        ) : rows.length === 0 ? (
          status === 'all' ? (
            <EmptyState icon={Receipt} title={empty.title}>
              Set a customer to pay on invoice from their page under{' '}
              <Link href="/customers" className="text-link no-underline hover:underline">
                Customers
              </Link>
              . Their sales on account are invoiced at the end of each week or month.
            </EmptyState>
          ) : (
            <EmptyState
              icon={status === 'open' ? Receipt : SearchX}
              title={empty.title}
              action={
                <Button kind="ghost" onClick={() => choose(status === 'open' ? 'all' : 'open')}>
                  {status === 'open' ? 'Show all invoices' : 'Show open invoices'}
                </Button>
              }
            >
              {empty.body}
            </EmptyState>
          )
        ) : (
          <div className={cx('transition-opacity', loading && 'opacity-60')} aria-busy={loading}>
            <InvoicesTable rows={rows} onOpen={(r) => setOpenId(r.id)} />
            <TableFooter count={rows.length} total={total} noun={['invoice', 'invoices']} page={page} pageSize={PAGE} onPage={setPage} busy={loading} />
          </div>
        )}
      </TableCard>

      {openId ? <InvoicePanel invoiceId={openId} canManage={canManage} onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </>
  );
}
