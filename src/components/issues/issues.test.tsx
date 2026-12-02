import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Point } from '@/components/pumps/data';
import type { Issue } from './data';

const get = vi.fn();
const post = vi.fn();
const patch = vi.fn();
vi.mock('@/lib/api', () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
    patch: (...a: unknown[]) => patch(...a),
  },
}));

const { getIssues, maintenanceReason, openText } = await import('./data');
const { IssuePanel, IssuesTable } = await import('./views');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  patch.mockReset();
});

const issue = (over: Partial<Issue> = {}): Issue => ({
  id: 'i1',
  stationId: 's1',
  pumpId: 'p5',
  place: 'charger',
  placeLabel: 'Charger 5',
  category: 'not_working',
  categoryLabel: 'Won’t charge',
  stopsSales: true,
  details: 'Error 41 on the screen',
  status: 'open',
  reportedAt: '2026-11-30T06:12:00Z',
  reportedBy: { id: 'u1', name: 'Aline Uwase' },
  note: null,
  updatedAt: null,
  updatedBy: null,
  resolvedAt: null,
  resolvedBy: null,
  ...over,
});

const point = (over: Partial<Point> = {}): Point => ({
  id: 'p5',
  pump_number: 5,
  product_type: 'EV_DC_ULTRA',
  product_types: ['EV_DC_ULTRA'],
  unit: 'KWH',
  kind: 'charger',
  connector_type: 'CCS',
  power_kw: 150,
  status: 'available',
  in_open_shift: true,
  last_sale_at: null,
  today: { quantity: 0, revenue: 0, sales: 0 },
  last_reading: null,
  price_per_unit: 420,
  maintenance: null,
  ...over,
});

describe('issue data', () => {
  it('asks for one station’s reports with the filter', async () => {
    get.mockResolvedValue({ data: { data: [], counts: { open: 0, in_progress: 0, resolved: 0 } } });
    await getIssues('s1', 'resolved');
    expect(get).toHaveBeenCalledWith('/issues', { params: { stationId: 's1', status: 'resolved', limit: 100 } });
  });

  it('writes a maintenance reason from the report, the note first', () => {
    expect(maintenanceReason(issue(), '')).toBe('Won’t charge: Error 41 on the screen (reported by Aline Uwase)');
    expect(maintenanceReason(issue(), 'Supplier called')).toBe('Won’t charge: Supplier called (reported by Aline Uwase)');
    expect(maintenanceReason(issue({ details: null, reportedBy: null }), '')).toBe('Won’t charge (reported by A former attendant)');
    expect(maintenanceReason(issue({ details: 'x'.repeat(600) }), '')).toHaveLength(500);
  });

  it('counts reports in words', () => {
    expect(openText(1)).toBe('1 open report');
    expect(openText(3)).toBe('3 open reports');
  });
});

describe('IssuesTable', () => {
  it('shows where, what, who and the status, and says when sales are stopped', async () => {
    const onOpen = vi.fn();
    render(<IssuesTable rows={[issue(), issue({ id: 'i2', place: 'station', placeLabel: 'Station', pumpId: null, category: 'power', categoryLabel: 'Power cut', stopsSales: false, details: null, status: 'in_progress', note: 'Called REG' })]} onOpen={onOpen} />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('Charger 5')).toBeTruthy();
    expect(within(rows[0]).getByText('Won’t charge')).toBeTruthy();
    expect(within(rows[0]).getByText('Aline Uwase')).toBeTruthy();
    expect(within(rows[0]).getByText('Stopping sales')).toBeTruthy();
    expect(within(rows[1]).getByText('In progress')).toBeTruthy();
    expect(within(rows[1]).getByText('Note: Called REG')).toBeTruthy();
    expect(within(rows[1]).queryByText('Stopping sales')).toBeNull();

    await userEvent.click(within(rows[1]).getByRole('button', { name: 'View the report on Station: Power cut' }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'i2' }));
  });
});

describe('IssuePanel', () => {
  it('marks a report in progress with a note, and takes the charger out of service', async () => {
    patch.mockResolvedValue({ data: issue({ status: 'in_progress' }) });
    post.mockResolvedValue({ data: {} });
    const onDone = vi.fn();
    render(<IssuePanel issue={issue()} point={point()} canManage onClose={() => {}} onDone={onDone} />);

    expect(screen.getByText('Error 41 on the screen')).toBeTruthy();
    expect(screen.getByText('In service')).toBeTruthy();
    await userEvent.click(screen.getByText('In progress', { selector: '.ant-segmented-item-label' }));
    await userEvent.type(screen.getByLabelText('Note'), 'Supplier technician at 15:00');
    await userEvent.click(screen.getByRole('checkbox', { name: /Also take Charger 5 out of service/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(patch).toHaveBeenCalledWith('/issues/i1', { status: 'in_progress', note: 'Supplier technician at 15:00' });
    expect(post).toHaveBeenCalledWith('/pumps/p5/maintenance', {
      reason: 'Won’t charge: Supplier technician at 15:00 (reported by Aline Uwase)',
    });
    expect(onDone).toHaveBeenCalledWith('Charger 5: Marked in progress. Charger 5 is out of service.');
  });

  it('offers to put an offline charger back in service once resolved', async () => {
    patch.mockResolvedValue({ data: issue({ status: 'resolved' }) });
    post.mockResolvedValue({ data: {} });
    const onDone = vi.fn();
    const offline = point({ status: 'offline', maintenance: { id: 'm1', pumpId: 'p5', pumpNumber: 5, startedAt: '2026-11-30T07:00:00Z', startedBy: 'Jean Claude', reason: 'x', endedAt: null, endedBy: null, resolution: null } });
    render(<IssuePanel issue={issue({ status: 'in_progress' })} point={offline} canManage onClose={() => {}} onDone={onDone} />);

    expect(screen.queryByRole('checkbox')).toBeNull();
    await userEvent.click(screen.getByText('Resolved', { selector: '.ant-segmented-item-label' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Also put Charger 5 back in service' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(patch).toHaveBeenCalledWith('/issues/i1', { status: 'resolved' });
    expect(post).toHaveBeenCalledWith('/pumps/p5/maintenance/end', { resolution: 'Fixed: won’t charge' });
    expect(onDone).toHaveBeenCalledWith('Charger 5: Report resolved. Charger 5 is back in service.');
  });

  it('asks for a change before saving, and keeps the report when the service step fails', async () => {
    patch.mockResolvedValue({ data: issue() });
    post.mockRejectedValue(new Error('Charger 5 is already out of service'));
    const onDone = vi.fn();
    render(<IssuePanel issue={issue()} point={point()} canManage onClose={() => {}} onDone={onDone} />);

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Change the status or write a note first.')).toBeTruthy();
    expect(patch).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('checkbox', { name: /Also take Charger 5 out of service/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(patch).not.toHaveBeenCalled();
    expect(await screen.findByText(/could not be taken out of service: Charger 5 is already out of service/)).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('is read only for the platform admin', () => {
    render(<IssuePanel issue={issue({ note: 'Called the supplier', updatedBy: 'Jean Claude', updatedAt: '2026-11-30T07:00:00Z' })} point={null} canManage={false} onClose={() => {}} onDone={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByText('Called the supplier')).toBeTruthy();
    expect(screen.getByText(/Latest note from Jean Claude/)).toBeTruthy();
  });
});
