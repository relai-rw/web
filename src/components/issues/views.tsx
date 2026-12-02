'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Segmented } from 'antd';
import { Building2, Check, Fuel, PlugZap, TriangleAlert, type LucideIcon } from 'lucide-react';
import { Banner, Button, Checkbox, SidePanel, StatusChip, TextField } from '@/components/ui';
import { endMaintenance, startMaintenance, type Point } from '@/components/pumps/data';
import { stamp } from '@/components/stock/views';
import { cx } from '@/lib/cx';
import {
  NOTE_MAX,
  STATUS,
  maintenanceReason,
  reporterName,
  updateIssue,
  type Issue,
  type IssuePlace,
  type IssueStatus,
} from './data';

const PLACE_ICON: Record<IssuePlace, LucideIcon> = { pump: Fuel, charger: PlugZap, station: Building2 };

const head = 'px-1.5 py-2.5 text-left type-overline text-11 font-medium text-text-muted first:pl-5 last:pr-5';
const cell = 'border-t border-border px-1.5 py-3 align-top first:pl-5 last:pr-5';

/** The report's status, and a second chip when the attendant said it is stopping sales. */
export function IssueChips({ issue }: { issue: Issue }) {
  const s = STATUS[issue.status];
  return (
    <span className="flex flex-wrap gap-1.5">
      <StatusChip tone={s.tone}>{s.label}</StatusChip>
      {issue.stopsSales && issue.status !== 'resolved' ? (
        <StatusChip tone="danger" icon={TriangleAlert}>
          Stopping sales
        </StatusChip>
      ) : null}
    </span>
  );
}

/** "Charger 5", with the icon of what it is. */
function Place({ issue }: { issue: Issue }) {
  const Icon = PLACE_ICON[issue.place];
  return (
    <span className="flex items-center gap-2 text-14 font-medium whitespace-nowrap text-text">
      <Icon size={16} aria-hidden className="shrink-0 text-text-muted" />
      {issue.placeLabel}
    </span>
  );
}

/** Reports, newest first. Each row opens its report. */
export function IssuesTable({ rows, onOpen }: { rows: Issue[]; onOpen: (issue: Issue) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-200 border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            {['Reported', 'Where', 'Problem', 'Status'].map((h) => (
              <th key={h} scope="col" className={cx(head, 'whitespace-nowrap')}>
                {h}
              </th>
            ))}
            <th scope="col" className={head}>
              <span className="sr-only">View</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={cell}>
                <span className="block text-14 whitespace-nowrap text-text">{stamp(r.reportedAt)}</span>
                <span className="block text-12 text-text-muted">{reporterName(r)}</span>
              </td>
              <td className={cell}>
                <Place issue={r} />
              </td>
              <td className={cell}>
                <span className="block text-14 font-medium text-text">{r.categoryLabel}</span>
                {r.details ? <span className="mt-0.5 line-clamp-2 block max-w-110 text-13 text-text-secondary">{r.details}</span> : null}
                {r.note ? (
                  <span className="mt-1 line-clamp-1 block max-w-110 text-12 text-text-muted">{`Note: ${r.note}`}</span>
                ) : null}
              </td>
              <td className={cell}>
                <IssueChips issue={r} />
              </td>
              <td className={cx(cell, 'text-right')}>
                <Button kind="ghost" onClick={() => onOpen(r)} aria-label={`View the report on ${r.placeLabel}: ${r.categoryLabel}`}>
                  View
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="type-overline text-11 font-medium text-text-muted">{label}</dt>
      <dd className="m-0 text-14 text-text">{children}</dd>
    </div>
  );
}

/**
 * One report: what the attendant said, what was done so far, and, for a
 * manager or company admin, the form that moves it on. A pump or charger can
 * be taken out of service (or put back) in the same step, which writes the
 * maintenance log as the Pumps and chargers page does.
 */
export function IssuePanel({
  issue,
  point,
  canManage,
  onClose,
  onDone,
}: {
  issue: Issue;
  /** The pump or charger's live state, when the report is about one. */
  point: Point | null;
  canManage: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [status, setStatus] = useState<IssueStatus>(issue.status);
  const [note, setNote] = useState('');
  const [service, setService] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const offline = Boolean(point?.maintenance);
  // Out of service while it is being dealt with; back in service once it is fixed.
  const offer = point ? (offline ? (status === 'resolved' ? 'end' : null) : status !== 'resolved' ? 'start' : null) : null;
  const changed = status !== issue.status || note.trim() !== '' || (offer !== null && service);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!changed) return setError('Change the status or write a note first.');
    setError(undefined);
    setSaving(true);
    try {
      const trimmed = note.trim();
      if (status !== issue.status || trimmed) {
        await updateIssue(issue.id, { ...(status !== issue.status ? { status } : {}), ...(trimmed ? { note: trimmed } : {}) });
      }
      let serviceNote = '';
      if (offer && service && point) {
        try {
          if (offer === 'start') await startMaintenance(point.id, maintenanceReason(issue, trimmed));
          else await endMaintenance(point.id, trimmed || `Fixed: ${issue.categoryLabel.toLowerCase()}`);
          serviceNote = offer === 'start' ? ` ${issue.placeLabel} is out of service.` : ` ${issue.placeLabel} is back in service.`;
        } catch (err) {
          setSaving(false);
          return setError(
            `The report was saved, but ${issue.placeLabel} could not be ${offer === 'start' ? 'taken out of' : 'put back in'} service: ${
              err instanceof Error ? err.message : 'try again from Pumps and chargers.'
            }`,
          );
        }
      }
      const said =
        status === issue.status ? 'Note added.' : status === 'resolved' ? 'Report resolved.' : status === 'open' ? 'Report reopened.' : 'Marked in progress.';
      onDone(`${issue.placeLabel}: ${said}${serviceNote}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The report could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      title={`${issue.placeLabel} · ${issue.categoryLabel}`}
      description={`Reported by ${reporterName(issue)} on ${stamp(issue.reportedAt)}.`}
      footer={
        canManage ? (
          <div className="flex justify-end gap-2.5 py-1">
            <Button kind="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button kind="primary" icon={Check} htmlType="submit" form="issue-update" loading={saving}>
              Save
            </Button>
          </div>
        ) : null
      }
    >
      <div className="flex flex-col gap-5.5">
        <IssueChips issue={issue} />

        <dl className="m-0 grid grid-cols-2 gap-4">
          <Fact label="Where">
            <Place issue={issue} />
          </Fact>
          <Fact label="Can it be used">{issue.stopsSales ? 'No, it is stopping sales' : 'Yes, with care'}</Fact>
          {point ? (
            <Fact label="Service">
              {offline ? `Out of service since ${stamp(point.maintenance!.startedAt)}` : 'In service'}
            </Fact>
          ) : null}
          {issue.resolvedAt ? (
            <Fact label="Resolved">{`${stamp(issue.resolvedAt)}${issue.resolvedBy ? ` by ${issue.resolvedBy}` : ''}`}</Fact>
          ) : null}
        </dl>

        <section aria-label="What the attendant said" className="flex flex-col gap-1.5">
          <h3 className="m-0 text-13 font-medium text-text-secondary">What the attendant said</h3>
          <p className="m-0 rounded-control bg-surface-muted px-4 py-3 text-14 leading-[1.55] text-text">
            {issue.details ?? <span className="text-text-muted">No details given.</span>}
          </p>
        </section>

        {issue.note ? (
          <section aria-label="Latest note" className="flex flex-col gap-1.5">
            <h3 className="m-0 text-13 font-medium text-text-secondary">
              {`Latest note${issue.updatedBy ? ` from ${issue.updatedBy}` : ''}${issue.updatedAt ? ` · ${stamp(issue.updatedAt)}` : ''}`}
            </h3>
            <p className="m-0 text-14 leading-[1.55] text-text">{issue.note}</p>
          </section>
        ) : null}

        {canManage ? (
          <form id="issue-update" onSubmit={submit} noValidate className="flex flex-col gap-5.5 border-t border-border pt-5.5">
            <div className="flex flex-col gap-2">
              <span id="issue-status" className="text-14 font-medium text-text-secondary">
                Status
              </span>
              <Segmented<IssueStatus>
                aria-labelledby="issue-status"
                block
                value={status}
                onChange={(v) => {
                  setStatus(v);
                  setService(false);
                }}
                options={(['open', 'in_progress', 'resolved'] as IssueStatus[]).map((s) => ({ value: s, label: STATUS[s].label }))}
              />
            </div>
            <TextField
              label="Note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              hint={
                status === 'resolved'
                  ? 'What was fixed. The attendants see it in the app.'
                  : 'What is being done, or who was called. The attendants see it in the app.'
              }
              maxLength={NOTE_MAX}
              autoComplete="off"
            />
            {offer ? (
              <Checkbox checked={service} onChange={(e) => setService(e.target.checked)}>
                {offer === 'start'
                  ? `Also take ${issue.placeLabel} out of service, so no sales can be recorded on it`
                  : `Also put ${issue.placeLabel} back in service`}
              </Checkbox>
            ) : null}
            {error ? <Banner tone="danger" title={error} /> : null}
          </form>
        ) : null}
      </div>
    </SidePanel>
  );
}
