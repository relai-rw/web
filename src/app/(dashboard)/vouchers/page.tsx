'use client';

import { Suspense, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Input, Select } from 'antd';
import { BadgePercent, CalendarClock, Plus, ReceiptText, Search, Ticket } from 'lucide-react';
import ExportButton from '@/components/ExportButton';
import { Banner, Button, KpiTile, PageHeader, TableCard, TableFooter } from '@/components/ui';
import { PanelError, PanelSkeleton, num } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { batchValue, listBatches } from '@/components/vouchers/types';
import { BATCH_STATE, BatchesTable, CreateBatchDrawer, dayLabel } from '@/components/vouchers/views';
import { useCodeMatch, useCompanyName } from '@/components/customers/views';
import { useAuthStore } from '@/store/auth-store';

/** Rows per page. */
const PAGE = 10;

export default function VouchersPage() {
  return (
    <Suspense>
      <VouchersView />
    </Suspense>
  );
}

/** Voucher batches (Pencil "Web / Vouchers"): prepaid coupons and promo vouchers. */
function VouchersView() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const canManage = user?.role === 'ADMIN';
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [now] = useState(() => Date.now());
  const list = usePolled(user?.companyId ?? 'company', () => listBatches(), 60_000);
  const companyName = useCompanyName(user?.companyId);
  // A voucher code finds its batch (by name: the lookup does not send the batch's id).
  const code = useCodeMatch(search);
  const codeBatch = code?.kind === 'voucher' ? code.voucher.batch_name : null;
  const all = list.data?.data ?? [];
  const term = search.trim().toLowerCase();
  const rows = all.filter(
    (b) => (!kind || b.kind === kind) && (!term || b.name === codeBatch || [b.name, b.customer?.name].some((v) => (v ?? '').toLowerCase().includes(term))),
  );
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages);
  const shown = rows.slice((current - 1) * PAGE, current * PAGE);
  const t = list.data?.totals;
  const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'Africa/Kigali' }).format(new Date()).toUpperCase();

  return (
    <>
      <PageHeader
        title="Vouchers"
        description={`Prepaid coupons for institutions and promo vouchers · each code works once, at any ${companyName ? `${companyName} station` : 'station of the company'}`}
        actions={
          <>
            <ExportButton
              filename="voucher-batches"
              data={all.map((b) => ({
                name: b.name,
                for: b.customer?.name ?? 'Anyone',
                kind: b.kind,
                value: batchValue(b),
                used: `${b.used} / ${b.count}`,
                left: b.kind === 'prepaid' ? b.value_left : '',
                expires: b.expires_on,
                status: BATCH_STATE[b.state].label,
              }))}
              columns={[
                { header: 'Batch', key: 'name' },
                { header: 'For', key: 'for' },
                { header: 'Kind', key: 'kind' },
                { header: 'Value', key: 'value' },
                { header: 'Used', key: 'used' },
                { header: 'Value left (RWF)', key: 'left' },
                { header: 'Expires', key: 'expires' },
                { header: 'Status', key: 'status' },
              ]}
            />
            {canManage ? (
              <Button kind="primary" icon={Plus} onClick={() => setCreating(true)}>
                Create batch
              </Button>
            ) : null}
          </>
        }
      />
      {notice ? <Banner tone="success" title={notice} /> : null}

      <section aria-label="Key figures" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile label="Prepaid outstanding" icon={Ticket} prefix="RWF" value={t ? num(t.prepaid_outstanding) : '…'} delta={{ text: t ? `${num(t.prepaid_outstanding_count)} vouchers paid for, not yet used` : '…', direction: 'flat' }} />
        <KpiTile label={`Used · ${month}`} icon={ReceiptText} value={t ? num(t.used_month) : '…'} delta={{ text: t ? `RWF ${num(t.used_month_prepaid_value)} of prepaid value` : '…', direction: 'flat' }} />
        <KpiTile label={`Promo discounts · ${month}`} icon={BadgePercent} prefix="RWF" value={t ? num(t.promo_discount_month) : '…'} delta={{ text: 'Taken off sales by promo vouchers', direction: 'flat' }} />
        <KpiTile label="Expiring in 30 days" icon={CalendarClock} value={t ? num(t.expiring_30) : '…'} delta={{ text: t ? `RWF ${num(t.expiring_30_value)} of prepaid value` : '…', direction: 'flat' }} />
      </section>

      <div role="search" aria-label="Filter batches" className="flex flex-wrap items-center gap-3">
        <Input aria-label="Search batches" prefix={<Search size={16} aria-hidden className="text-text-muted" />} placeholder="Search batch, customer or code" value={search} onChange={(e) => (setSearch(e.target.value), setPage(1))} allowClear className="w-80" />
        <Select aria-label="Kind" value={kind} onChange={(v) => (setKind(v), setPage(1))} className="w-44" options={[{ value: '', label: 'All kinds' }, { value: 'prepaid', label: 'Prepaid' }, { value: 'promo', label: 'Promo' }]} />
      </div>

      <TableCard label="Voucher batches">
        {list.error && !list.data ? (
          <div className="p-5">
            <PanelError message="Vouchers could not be loaded." onRetry={list.reload} />
          </div>
        ) : !list.data ? (
          <div className="p-5">
            <PanelSkeleton rows={6} />
          </div>
        ) : rows.length === 0 ? (
          <p className="m-0 px-5 py-10 text-center text-14 text-text-secondary">
            {all.length ? 'No batch matches.' : canManage ? 'No vouchers yet. Create a batch for an institution that pays in advance, or a promotion.' : 'No vouchers yet.'}
          </p>
        ) : (
          <>
            <BatchesTable rows={shown} now={now} onOpen={(b) => router.push(`/vouchers/${b.id}`)} />
            <TableFooter
              count={shown.length}
              total={rows.length}
              of={all.length}
              noun={['batch', 'batches']}
              page={current}
              pageSize={PAGE}
              onPage={setPage}
              note="an expired batch can be extended from its page"
            />
          </>
        )}
      </TableCard>

      <CreateBatchDrawer
        open={creating}
        onClose={() => setCreating(false)}
        onDone={(b) => {
          setCreating(false);
          setNotice(`${b.count} vouchers created, valid until ${dayLabel(b.expires_on)}. Print the sheet from the batch page.`);
          router.push(`/vouchers/${b.id}`);
        }}
      />
    </>
  );
}
