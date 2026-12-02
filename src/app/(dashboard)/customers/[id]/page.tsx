'use client';

import { Suspense, useState } from 'react';
import { useParams } from 'next/navigation';
import { BadgePercent, FileText, Pencil, Plus, Receipt, ReceiptText, Wallet } from 'lucide-react';
import ExportButton from '@/components/ExportButton';
import { Banner, Button, KpiTile, PageHeader, Panel, TableFooter } from '@/components/ui';
import { PanelError, PanelSkeleton, num, rwf } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { useShellCrumb } from '@/components/shell/AppShell';
import { fullDate } from '@/lib/dates';
import { productName } from '@/lib/product-types';
import { discountPhrase, discountWords, getCustomer, getStatement, updateCard, type Card, type Statement } from '@/components/customers/types';
import {
  AddCardDrawer,
  CardsTable,
  discountProducts,
  EditCustomerDrawer,
  PanelLink,
  StatementTable,
  StopCardDrawer,
  TopUpDrawer,
  useCompanyName,
} from '@/components/customers/views';
import { printCard, printStatement } from '@/components/customers/print';
import { PERIOD, billingOf, termsWords } from '@/components/customers/billing';
import { AccountBlockedBanner, BillingPanel, EditBillingPanel } from '@/components/customers/billing-panels';
import { CustomerInvoicesPanel } from '@/components/invoices/views';
import { useAuthStore } from '@/store/auth-store';

/** Cards and statement entries per page. */
const PAGE = 10;

const kigali = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'Africa/Kigali' }).format(new Date(iso));
/** "November 2026" for a statement that starts on 2026-11-01. */
const periodOf = (st: Statement) => new Date(`${st.from}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "1 Nov" */
const dayOf = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default function CustomerPage() {
  return (
    <Suspense>
      <CustomerView />
    </Suspense>
  );
}

/**
 * One customer (Pencil "Web / Customer · Kivu Logistics"): balance or what they
 * owe on account, cards, invoices, statement and terms.
 */
function CustomerView() {
  const { id } = useParams<{ id: string }>();
  const user = useAuthStore((s) => s.user);
  const canManage = user?.role === 'ADMIN';
  const customer = usePolled(id, () => getCustomer(id), 60_000);
  const statement = usePolled(`${id}-statement`, () => getStatement(id), 60_000);
  const companyName = useCompanyName(user?.companyId);
  const [cardPage, setCardPage] = useState(1);
  const [entryPage, setEntryPage] = useState(1);
  const [panel, setPanel] = useState<'topup' | 'card' | 'edit' | 'billing' | null>(null);
  const [stopping, setStopping] = useState<Card | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const c = customer.data;
  useShellCrumb(c?.name);

  const changed = (message: string) => {
    setNotice(message);
    setFailure(null);
    customer.reload();
    statement.reload();
  };

  if (customer.error && !c) {
    return (
      <>
        <PageHeader title="Customer" />
        <Panel title="Customer">
          <PanelError message="This customer could not be loaded." onRetry={customer.reload} />
        </Panel>
      </>
    );
  }
  if (!c) return <PanelSkeleton rows={8} />;

  const invoice = billingOf(c) === 'invoice';
  const account = c.account ?? null;
  // An invoice customer's balance shows only while there is some left from when they paid in advance,
  // and the statement only then or when it has entries.
  const showBalance = !invoice || c.balance > 0;
  const showStatement = showBalance || Boolean(statement.data?.entries.length);
  const termsText =
    c.payment_terms_days == null ? '' : c.payment_terms_days === 0 ? ', due when issued' : `, ${termsWords(c.payment_terms_days)} to pay`;
  const billedWords = invoice ? `invoiced ${c.billing_period ? PERIOD[c.billing_period].label.toLowerCase() : 'on account'}${termsText}` : 'prepaid';
  const alert = c.low_balance_alert;
  const low = alert != null && c.balance < alert;
  const since = fullDate(new Date(c.created_at)).replace(/^\w+ /, '');
  const sinceShort = kigali(c.created_at, { day: 'numeric', month: 'short', year: 'numeric' });
  const month = kigali(new Date().toISOString(), { month: 'short' }).toUpperCase();
  const cardPages = Math.max(1, Math.ceil(c.cards.length / PAGE));
  const cardsShown = c.cards.slice((Math.min(cardPage, cardPages) - 1) * PAGE, Math.min(cardPage, cardPages) * PAGE);
  const entries = statement.data ? [...statement.data.entries].reverse() : [];
  const entryPages = Math.max(1, Math.ceil(entries.length / PAGE));
  const entriesShown = entries.slice((Math.min(entryPage, entryPages) - 1) * PAGE, Math.min(entryPage, entryPages) * PAGE);
  const detailOf = (e: Statement['entries'][number]) =>
    e.sale
      ? `${e.sale.station ?? 'Station'}${e.sale.pump_label ? ` · ${e.sale.pump_label}` : e.sale.pump_number ? ` · Pump ${e.sale.pump_number}` : ''}`
      : `${{ topup: 'Top-up', refund: 'Refund of an undone sale', adjustment: 'Adjustment', sale: 'Sale' }[e.kind]}${e.method ? ` · ${{ bank: 'bank transfer', momo: 'MoMo', cash: 'cash' }[e.method]}` : ''}`;
  const downloadStatement = () => {
    const st = statement.data;
    if (!st) return;
    printStatement({
      companyName: companyName || 'Fuel station',
      customerName: c.name,
      period: periodOf(st),
      opening: st.opening_balance,
      closing: st.closing_balance,
      rows: entries.map((e) => ({
        date: kigali(e.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
        detail: detailOf(e),
        sub: e.sale ? [e.sale.card, e.sale.vehicle_plate, e.sale.attendant].filter(Boolean).join(' · ') : [e.reference, e.note].filter(Boolean).join(' · '),
        quantity: e.sale ? e.sale.quantity.toFixed(1) : '—',
        discount: e.sale ? num(e.sale.discount_amount) : '—',
        amount: `${e.amount > 0 ? '+' : '−'}${num(Math.abs(e.amount))}`,
        balance: num(e.balance_after),
      })),
    }).catch((err: unknown) => setFailure(err instanceof Error ? err.message : 'The statement could not be downloaded.'));
  };
  const print = (card: Card) =>
    printCard({ companyName: companyName || 'Fuel station', customerName: c.name, holderName: card.holder_name, plate: card.vehicle_plate, code: card.code, label: card.label }).catch(
      (err: unknown) => setFailure(err instanceof Error ? err.message : 'The card could not be printed.'),
    );

  return (
    <>
      <PageHeader
        title={c.name}
        description={`${c.kind === 'person' ? 'Person' : 'Company'} · customer since ${since} · ${c.cards.length} ${c.cards.length === 1 ? 'card' : 'cards'} · ${billedWords} · ${discountPhrase(c.discounts, productName)}`}
        actions={
          <>
            {statement.data && showStatement ? (
              <ExportButton
                label="Statement"
                icon={FileText}
                onPdf={downloadStatement}
                filename={`${c.name}-statement-${statement.data.from}`}
                data={[...statement.data.entries].reverse().map((e) => ({
                  date: e.at.slice(0, 10),
                  detail: e.sale ? `${e.sale.station ?? ''} · ${e.sale.card ?? ''} · ${e.sale.vehicle_plate ?? ''}` : `${e.kind}${e.reference ? ` · ${e.reference}` : ''}`,
                  quantity: e.sale ? e.sale.quantity : '',
                  discount: e.sale ? e.sale.discount_amount : '',
                  amount: e.amount,
                  balance: e.balance_after,
                }))}
                columns={[
                  { header: 'Date', key: 'date' },
                  { header: 'Detail', key: 'detail' },
                  { header: 'Litres or kWh', key: 'quantity' },
                  { header: 'Discount (RWF)', key: 'discount' },
                  { header: 'Amount (RWF)', key: 'amount' },
                  { header: 'Balance (RWF)', key: 'balance' },
                ]}
              />
            ) : null}
            {canManage ? (
              <>
                <Button icon={Pencil} onClick={() => setPanel('edit')}>
                  Edit
                </Button>
                {invoice ? null : (
                  <Button kind="primary" icon={Plus} onClick={() => setPanel('topup')}>
                    Record top-up
                  </Button>
                )}
              </>
            ) : null}
          </>
        }
      />

      {notice ? <Banner tone="success" title={notice} /> : null}
      {failure ? <Banner tone="danger" title={failure} /> : null}
      {c.status === 'suspended' ? (
        <Banner tone="warning" title="This customer is suspended">
          Their cards are refused at the pump. The balance is kept until the account is reactivated.
        </Banner>
      ) : null}
      {invoice && c.status !== 'suspended' ? <AccountBlockedBanner customer={c} /> : null}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Key figures" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {invoice ? (
              <KpiTile
                label="Owed"
                icon={Receipt}
                prefix="RWF"
                value={account ? num(account.owed) : '…'}
                valueTone={account && account.overdue > 0 ? 'danger' : undefined}
                delta={{
                  text: !account
                    ? 'On account'
                    : account.overdue > 0
                      ? `${rwf(account.overdue)} overdue`
                      : account.credit_left !== null
                        ? `${rwf(Math.max(0, account.credit_left))} of credit left`
                        : 'Nothing overdue · no credit limit',
                  direction: 'flat',
                }}
              />
            ) : (
              <KpiTile
                label="Balance"
                icon={Wallet}
                prefix="RWF"
                value={num(c.balance)}
                valueTone={c.balance === 0 ? 'danger' : undefined}
                delta={{ text: alert != null ? `${low ? 'Below' : 'Alert below'} ${rwf(alert)}` : 'No alert set', direction: 'flat', good: !low }}
              />
            )}
            <KpiTile
              label={`Spent · ${month}`}
              icon={ReceiptText}
              prefix="RWF"
              value={num(c.month.sales)}
              delta={{ text: `${c.month.quantity.toFixed(1)} L and kWh at ${c.month.stations} ${c.month.stations === 1 ? 'station' : 'stations'}`, direction: 'flat' }}
            />
            <KpiTile
              label={`Discount · ${month}`}
              icon={BadgePercent}
              prefix="RWF"
              value={num(c.month.discount)}
              delta={{ text: discountWords(c.discounts), direction: 'flat' }}
            />
          </section>

          <Panel
            title="Cards"
            meta={`${c.cards.length} ${c.cards.length === 1 ? 'card shares' : 'cards share'} the ${invoice ? 'account' : 'balance'} · each has its own limit`}
            extra={canManage ? <PanelLink label="Add card" onClick={() => setPanel('card')} /> : undefined}
            padded={false}
          >
            <CardsTable
              cards={cardsShown}
              now={now}
              canManage={canManage}
              onPrint={print}
              onStop={setStopping}
              onReactivate={(card) =>
                updateCard(c.id, card.id, { status: 'active' })
                  .then(() => changed(`Card ${card.label} works again.`))
                  .catch((err: unknown) => setFailure(err instanceof Error ? err.message : 'The card could not be reactivated.'))
              }
            />
            {c.cards.length ? (
              <TableFooter count={cardsShown.length} total={c.cards.length} noun={['card', 'cards']} page={Math.min(cardPage, cardPages)} pageSize={PAGE} onPage={setCardPage} />
            ) : null}
          </Panel>

          <CustomerInvoicesPanel customer={c} canManage={canManage} onChanged={customer.reload} />

          {showStatement ? (
            <Panel
              title={`Statement · ${statement.data ? periodOf(statement.data).split(' ')[0] : 'this month'}`}
              meta={statement.data ? `Opened at ${rwf(statement.data.opening_balance)} on ${dayOf(statement.data.from)}` : undefined}
              extra={statement.data ? <PanelLink label="Download PDF" onClick={downloadStatement} /> : undefined}
              padded={false}
            >
              {statement.error && !statement.data ? (
                <div className="p-5">
                  <PanelError message="The statement could not be loaded." onRetry={statement.reload} />
                </div>
              ) : !statement.data ? (
                <div className="p-5">
                  <PanelSkeleton rows={5} />
                </div>
              ) : (
                <>
                  <StatementTable statement={{ ...statement.data, entries: [...entriesShown].reverse() }} now={now} />
                  {entries.length ? (
                    <TableFooter
                      count={entriesShown.length}
                      total={entries.length}
                      noun={['entry', 'entries']}
                      page={Math.min(entryPage, entryPages)}
                      pageSize={PAGE}
                      onPage={setEntryPage}
                    />
                  ) : null}
                </>
              )}
            </Panel>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <BillingPanel customer={c} canManage={canManage} onEdit={() => setPanel('billing')} />
          <Panel title="Discount" extra={canManage ? <PanelLink label="Edit" onClick={() => setPanel('edit')} /> : undefined} padded={false}>
            <dl className="m-0 flex flex-col px-5 py-1.5">
              {discountProducts(c.discounts).map((p, i) => {
                const d = c.discounts.find((x) => x.product_type === p);
                return (
                  <div key={p} className={`flex items-center justify-between py-2.5 ${i ? 'border-t border-border' : ''}`}>
                    <dt className="text-14 text-text-secondary">{productName(p)}</dt>
                    <dd className="m-0 font-mono text-13 font-medium text-text">
                      {d ? `−${d.amount_per_unit} ${p.startsWith('EV') ? 'RWF/kWh' : 'RWF/L'}` : 'None'}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </Panel>
          {showBalance ? (
            <Panel title="Balance alerts" extra={canManage ? <PanelLink label="Edit" onClick={() => setPanel('edit')} /> : undefined} padded={false}>
              <dl className="m-0 flex flex-col px-5 py-1.5">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-14 text-text-secondary">Alert managers below</dt>
                  <dd className={`m-0 text-right font-medium ${alert != null ? 'font-mono text-13 text-text' : 'text-14 text-text-muted'}`}>
                    {alert != null ? rwf(alert) : 'Not set'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border py-2.5">
                  <dt className="text-14 text-text-secondary">Stop card sales at</dt>
                  <dd className="m-0 text-right font-mono text-13 font-medium text-text" title="Cards are refused once the balance reaches RWF 0">
                    {rwf(0)}
                  </dd>
                </div>
              </dl>
            </Panel>
          ) : null}
          <Panel title="Details" extra={canManage ? <PanelLink label="Edit" onClick={() => setPanel('edit')} /> : undefined} padded={false}>
            <dl className="m-0 flex flex-col px-5 py-1.5">
              {[
                ['Contact', c.contact_name ?? '—', false],
                ['Phone', c.phone ?? '—', true],
                ['Email', c.email ?? '—', false],
                ['TIN', c.tin ?? '—', true],
                ['Customer since', sinceShort, false],
              ].map(([k, v, mono], i) => (
                <div key={String(k)} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'border-t border-border' : ''}`}>
                  <dt className="text-14 text-text-secondary">{k}</dt>
                  <dd className={`m-0 truncate text-right font-medium text-text ${mono ? 'font-mono text-13' : 'text-14'}`}>{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </div>
      </div>

      {canManage ? (
        <>
          <TopUpDrawer
            customer={c}
            open={panel === 'topup'}
            onClose={() => setPanel(null)}
            onDone={(amount) => {
              setPanel(null);
              changed(`${rwf(amount)} added to ${c.name}’s balance.`);
            }}
          />
          <AddCardDrawer
            customer={c}
            companyName={companyName || 'Your company'}
            open={panel === 'card'}
            onClose={() => setPanel(null)}
            onDone={(card) => {
              setPanel(null);
              changed(`Card ${card.label} is ready, code ${card.code}. Print it from the card’s menu.`);
            }}
          />
          {panel === 'billing' ? (
            <EditBillingPanel
              customer={c}
              onClose={() => setPanel(null)}
              onDone={(saved) => {
                setPanel(null);
                changed(billingOf(saved) === 'invoice' ? 'Billing saved. Sales on account are invoiced from now on.' : 'Billing saved. Sales are paid from the prepaid balance from now on.');
              }}
            />
          ) : null}
          {panel === 'edit' ? (
            <EditCustomerDrawer
              customer={c}
              open
              onClose={() => setPanel(null)}
              onDone={() => {
                setPanel(null);
                changed('Changes saved.');
              }}
            />
          ) : null}
          <StopCardDrawer
            customerId={c.id}
            card={stopping}
            onClose={() => setStopping(null)}
            onDone={(card) => {
              setStopping(null);
              changed(`Card ${card.label} is stopped.`);
            }}
          />
        </>
      ) : null}
    </>
  );
}
