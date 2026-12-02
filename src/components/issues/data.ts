import api from '@/lib/api';
import type { StatusTone } from '@/components/ui';

export type IssueStatus = 'open' | 'in_progress' | 'resolved';
export type IssuePlace = 'pump' | 'charger' | 'station';
/** What the list shows: active is open and in progress together. */
export type IssueFilter = 'active' | 'resolved' | 'all';

/** GET /issues, one report, as the API presents it. */
export interface Issue {
  id: string;
  stationId: string;
  pumpId: string | null;
  place: IssuePlace;
  /** "Pump 2", "Charger 5", "Station". */
  placeLabel: string;
  category: string;
  /** "Won’t charge", "Power cut". */
  categoryLabel: string;
  stopsSales: boolean;
  details: string | null;
  status: IssueStatus;
  reportedAt: string;
  reportedBy: { id: string; name: string | null } | null;
  note: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export interface IssueList {
  data: Issue[];
  counts: Record<IssueStatus, number>;
}

export const NOTE_MAX = 500;

export const STATUS: Record<IssueStatus, { label: string; tone: StatusTone }> = {
  open: { label: 'Open', tone: 'warning' },
  in_progress: { label: 'In progress', tone: 'info' },
  resolved: { label: 'Resolved', tone: 'success' },
};

export const getIssues = (stationId: string, status: IssueFilter, limit = 100) =>
  api.get('/issues', { params: { stationId, status, limit } }).then((r) => r.data as IssueList);

export const updateIssue = (id: string, body: { status?: IssueStatus; note?: string }) =>
  api.patch(`/issues/${id}`, body).then((r) => r.data as Issue);

/** "Aline Uwase", or who it was when the account is gone. */
export const reporterName = (issue: Issue) => issue.reportedBy?.name ?? 'A former attendant';

/** What goes in the maintenance log when a report takes its pump out of service. */
export function maintenanceReason(issue: Issue, note: string): string {
  const said = note.trim() || issue.details?.trim() || '';
  const reason = `${issue.categoryLabel}${said ? `: ${said}` : ''} (reported by ${reporterName(issue)})`;
  return reason.length > 500 ? `${reason.slice(0, 499)}…` : reason;
}

/** "1 open report", "3 open reports". */
export const openText = (n: number) => `${n} open ${n === 1 ? 'report' : 'reports'}`;
