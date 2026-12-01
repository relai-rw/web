'use client';

import { useMemo, useState } from 'react';
import { Input, Select } from 'antd';
import { Ban, CircleCheck, Search } from 'lucide-react';
import { PageHeader, Panel, StatusChip } from '@/components/ui';
import { PanelError, PanelSkeleton, num } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { OnlineDot } from '@/components/chargers/views';
import { ago, connectorLook, getAllChargePoints, kigaliExact, type ChargePoint } from '@/components/chargers/data';
import { cx } from '@/lib/cx';
import { useAuthStore } from '@/store/auth-store';

const POLL_MS = 30_000;

const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;

/** The companies in the list, by name, for the filter. */
function companiesOf(rows: ChargePoint[]): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const cp of rows) if (cp.company_id) seen.set(cp.company_id, cp.company_name || 'Unnamed company');
  return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Its connectors and what each reports while it is online; otherwise how many it has. */
function Connectors({ cp }: { cp: ChargePoint }) {
  const list = [...cp.connectors].sort((a, b) => a.connector_id - b.connector_id);
  if (cp.status !== 'active' || !cp.connected || list.length === 0) {
    return <span className="text-14 text-text">{plural(list.length, 'connector', 'connectors')}</span>;
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {list.map((c) => (
        <li key={c.connector_id} className="text-13 whitespace-nowrap text-text">
          {`Connector ${c.connector_id} · ${connectorLook(c, true).label}`}
        </li>
      ))}
    </ul>
  );
}

/**
 * Every charger that connects to Relai over OCPP, in every company, for the
 * platform admin: where it is, whether it is online and when it was last
 * heard from, its firmware and connectors, and retired ones too. Not designed;
 * built from the components, as Sync health is. A station's own Pumps and
 * chargers page has the detail and the commands.
 */
export default function AdminChargersPage() {
  const platform = useAuthStore((s) => s.user?.role === 'SUPERADMIN');
  const list = usePolled(platform ? 'all-chargers' : null, getAllChargePoints, POLL_MS);
  const [q, setQ] = useState('');
  const [company, setCompany] = useState<string | undefined>();
  const now = list.updatedAt ?? 0;
  const rows = useMemo(() => list.data ?? [], [list.data]);
  const companies = useMemo(() => companiesOf(rows), [rows]);

  const needle = q.trim().toLowerCase();
  const shown = rows.filter(
    (cp) =>
      (!company || cp.company_id === company) &&
      (!needle ||
        [cp.name, cp.ocpp_identity, cp.station_name, cp.company_name].some((v) => (v ?? '').toLowerCase().includes(needle))),
  );
  const retired = shown.filter((cp) => cp.status === 'retired').length;
  const online = shown.filter((cp) => cp.status === 'active' && cp.connected).length;
  const offline = shown.length - retired - online;

  const head =
    'px-3 py-2.5 text-left type-overline text-11 font-medium whitespace-nowrap text-text-muted first:pl-5 last:pr-5';
  const cell = 'border-t border-border px-3 py-3 align-top first:pl-5 last:pr-5';

  return (
    <>
      <PageHeader
        title="Chargers"
        description="Every charger that connects to Relai, in every company. Each station’s Pumps and chargers page has the detail."
      />
      <div role="search" aria-label="Filter chargers" className="flex flex-wrap gap-3">
        <Input
          aria-label="Search chargers"
          placeholder="Search charger, ID, station or company"
          prefix={<Search size={16} aria-hidden className="text-text-muted" />}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          allowClear
          className="w-full sm:w-80"
        />
        <Select
          aria-label="Company"
          placeholder="All companies"
          allowClear
          showSearch
          optionFilterProp="label"
          value={company}
          onChange={setCompany}
          className="w-full sm:w-60"
          options={companies.map((c) => ({ value: c.id, label: c.name }))}
        />
      </div>
      <Panel
        title={plural(shown.length, 'charger', 'chargers')}
        meta={`${num(online)} online · ${num(offline)} offline · ${num(retired)} retired · refreshes every 30 seconds`}
        padded={false}
      >
        {list.error && !list.data ? (
          <div className="p-5">
            <PanelError message="Chargers could not be loaded." onRetry={list.reload} />
          </div>
        ) : !list.data ? (
          <div className="p-5">
            <PanelSkeleton rows={6} />
          </div>
        ) : shown.length === 0 ? (
          <p className="m-0 px-5 py-12 text-center text-14 text-text-secondary">
            {needle || company ? 'No charger matches.' : 'No charger has been added yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-240 border-collapse">
              <caption className="sr-only">Every charger, by company, station and name</caption>
              <thead className="bg-surface-muted">
                <tr>
                  {['Charger', 'Company', 'Station', 'Connection', 'Firmware', 'Connectors', 'Status'].map((h) => (
                    <th key={h} scope="col" className={head}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((cp) => (
                  <tr key={cp.id}>
                    <th scope="row" className={cx(cell, 'text-left font-normal')}>
                      <span className="flex flex-col gap-0.5">
                        <span className="text-14 font-semibold text-text">{cp.name}</span>
                        <span className="font-mono text-12 break-all text-text-muted">{cp.ocpp_identity}</span>
                      </span>
                    </th>
                    <td className={cx(cell, 'text-14 text-text')}>{cp.company_name || '—'}</td>
                    <td className={cx(cell, 'text-14 text-text')}>{cp.station_name || '—'}</td>
                    <td className={cell}>
                      <span className="flex flex-col gap-0.5">
                        {/* Online or offline here; retired is in Status. */}
                        <OnlineDot charger={{ status: 'active', connected: cp.status === 'active' && cp.connected }} />
                        <span className="text-12 whitespace-nowrap text-text-muted">
                          {cp.last_seen_at ? (
                            <>
                              {'Last seen '}
                              <time dateTime={cp.last_seen_at} title={`${kigaliExact(cp.last_seen_at)}, Kigali time`}>
                                {ago(cp.last_seen_at, now)}
                              </time>
                            </>
                          ) : (
                            'Never connected'
                          )}
                        </span>
                      </span>
                    </td>
                    <td className={cx(cell, 'font-mono text-13', cp.firmware_version ? 'text-text' : 'text-text-muted')}>
                      {cp.firmware_version ?? 'Not reported'}
                    </td>
                    <td className={cell}>
                      <Connectors cp={cp} />
                    </td>
                    <td className={cell}>
                      {cp.status === 'retired' ? (
                        <StatusChip tone="neutral" icon={Ban}>
                          Retired
                        </StatusChip>
                      ) : (
                        <StatusChip tone="success" icon={CircleCheck}>
                          Active
                        </StatusChip>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
