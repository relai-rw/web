'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Segmented } from 'antd';
import { CircleCheck, MessageSquareWarning } from 'lucide-react';
import { Banner, EmptyState, PageHeader, Panel } from '@/components/ui';
import { PanelError, PanelSkeleton, num } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { getPoints } from '@/components/pumps/data';
import { getIssues, type Issue, type IssueFilter } from '@/components/issues/data';
import { IssuePanel, IssuesTable } from '@/components/issues/views';
import { useAuthStore } from '@/store/auth-store';
import { useStationStore } from '@/store/station-store';

/**
 * Problems attendants reported from the app: a pump that does not dispense, a
 * charger that stops, a power cut. Managers and company admins move each one
 * on; the platform admin reads them.
 */
export default function IssuesPage() {
  const { currentStation } = useStationStore();
  const role = useAuthStore((s) => s.user?.role);
  const canManage = role === 'ADMIN' || role === 'MANAGER';
  const stationId = currentStation?.id ?? null;

  const [filter, setFilter] = useState<IssueFilter>('active');
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Polled, so a report made at the pump shows up without a refresh.
  const list = usePolled(stationId ? `${stationId}:${filter}` : null, () => getIssues(stationId!, filter), 30_000);
  const points = usePolled(stationId, () => getPoints(stationId!), 60_000);

  // While the next station or filter loads, the last answer stays; rows that no longer belong are left out.
  const rows = (list.data?.data ?? []).filter(
    (r) => r.stationId === stationId && (filter === 'all' || (filter === 'resolved') === (r.status === 'resolved')),
  );
  const counts = list.data?.counts;
  const open: Issue | undefined = rows.find((r) => r.id === openId);
  const stopping = rows.filter((r) => r.stopsSales && r.status !== 'resolved').length;

  if (!stationId || !currentStation) {
    return <PageHeader title="Issues" description="Choose a station in the sidebar to see what attendants reported." />;
  }

  return (
    <>
      <PageHeader
        title="Issues"
        description={`${currentStation.name} · problems attendants reported from the app, newest first`}
        actions={
          <Segmented<IssueFilter>
            aria-label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'active', label: `Needs action${counts ? ` ${num(counts.open + counts.in_progress)}` : ''}` },
              { value: 'resolved', label: `Resolved${counts ? ` ${num(counts.resolved)}` : ''}` },
              { value: 'all', label: 'All' },
            ]}
          />
        }
      />

      {notice ? <Banner tone="success" title={notice} /> : null}
      {list.error && list.data ? (
        <Banner tone="warning" title="Showing the last reports received; the latest could not be loaded." />
      ) : null}

      {filter === 'active' && stopping > 0 ? (
        <Banner
          tone="danger"
          title={`${stopping} ${stopping === 1 ? 'report says it is' : 'reports say they are'} stopping sales`}
        >
          Take a pump or charger out of service from its report, so attendants cannot record sales on it while it is fixed.
        </Banner>
      ) : null}

      <Panel title="Reports" meta="Times in Kigali" padded={false}>
        {list.error && !list.data ? (
          <div className="p-5">
            <PanelError message="The reports could not be loaded." onRetry={list.reload} />
          </div>
        ) : !list.data ? (
          <div className="p-5">
            <PanelSkeleton rows={5} />
          </div>
        ) : rows.length === 0 ? (
          filter === 'active' ? (
            <EmptyState icon={CircleCheck} title="Nothing needs action">
              When an attendant reports a problem from the app, it shows here and you get a notification.
            </EmptyState>
          ) : (
            <EmptyState icon={MessageSquareWarning} title={filter === 'resolved' ? 'No resolved reports yet' : 'No reports yet'}>
              Attendants report problems from the app, under Report a problem on the shift screen.
            </EmptyState>
          )
        ) : (
          <IssuesTable rows={rows} onOpen={(issue) => setOpenId(issue.id)} />
        )}
      </Panel>
      <p className="m-0 text-12 text-text-muted">
        A report does not change what attendants can sell on. Taking a pump or charger out of service is recorded on{' '}
        <Link href="/pumps" className="text-link no-underline hover:underline">
          Pumps and chargers
        </Link>
        .
      </p>

      {open ? (
        <IssuePanel
          key={open.id}
          issue={open}
          point={open.pumpId ? ((points.data ?? []).find((p) => p.id === open.pumpId) ?? null) : null}
          canManage={canManage}
          onClose={() => setOpenId(null)}
          onDone={(message) => {
            setOpenId(null);
            setNotice(message);
            list.reload();
            points.reload();
          }}
        />
      ) : null}
    </>
  );
}
