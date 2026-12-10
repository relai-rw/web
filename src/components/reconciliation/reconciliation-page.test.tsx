import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Report } from './types';

const get = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }));
let search = new URLSearchParams();
vi.mock('next/navigation', () => ({ useSearchParams: () => search, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const { useAuthStore } = await import('@/store/auth-store');
const { useStationStore } = await import('@/store/station-store');
const { default: ReconciliationPage } = await import('@/app/(dashboard)/reconciliation/page');

/** 12:30 on Friday 20 Nov 2026 in Kigali. */
const NOW = new Date('2026-11-20T10:30:00Z');

const report = (date: string, generatedAt: string): Report => ({
  id: `r-${date}`,
  stationId: 's1',
  date,
  expectedRevenue: 1_000_000,
  recordedRevenue: 1_000_000,
  difference: 0,
  expectedBasis: 'metered',
  status: 'BALANCED',
  pumpBreakdown: [],
  paymentBreakdown: [],
  attendantBreakdown: [],
  totalLiters: 600,
  totalKwh: 0,
  totalTransactions: 40,
  shiftCount: 1,
  volumeDifference: { liters: 0, kwh: 0 },
  tolerance: 0.5,
  unresolvedCount: 0,
  decisions: [],
  reviewedAt: null,
  reviewedBy: null,
  generatedAt,
});

/** The API: the report for each day given, nothing else. */
const serve = (reports: Record<string, Report>) =>
  get.mockImplementation(async (url: string) => {
    const day = /^\/reconciliation\/s1\/(\d{4}-\d{2}-\d{2})$/.exec(url)?.[1];
    if (day) {
      if (reports[day]) return { data: reports[day] };
      throw new Error(`No reconciliation report found for station s1 on ${day}`);
    }
    if (url === '/charging-sessions') return { data: { data: [] } };
    return { data: [] };
  });

const page = () => document.body.textContent ?? '';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  get.mockReset();
  post.mockReset();
  search = new URLSearchParams();
  useAuthStore.setState({ user: { id: 'u1', email: 'm@x.test', name: 'Claudine Mukamana', role: 'MANAGER', companyId: 'co1' } });
  useStationStore.setState({ currentStation: { id: 's1', name: 'Kigali Central' } as never });
});
afterEach(() => vi.useRealTimers());

describe('Reconciliation page', () => {
  it("says today's report is the day so far, when it last ran, and reconciles again on demand", async () => {
    search = new URLSearchParams('date=2026-11-20');
    // Built by the midday run, 12:00 in Kigali.
    serve({ '2026-11-20': report('2026-11-20', '2026-11-20T10:00:00Z') });
    render(<ReconciliationPage />);
    expect(await screen.findByText('Recorded revenue')).toBeTruthy();
    expect(page()).toContain('Friday 20 November 2026, so far · Last run 12:00');

    post.mockResolvedValue({ data: report('2026-11-20', '2026-11-20T10:31:00Z') });
    await userEvent.click(screen.getByRole('button', { name: 'Reconcile now' }));
    expect(post).toHaveBeenCalledWith('/reconciliation/s1/generate', {}, { params: { date: '2026-11-20' } });
    await vi.waitFor(() => expect(page()).toContain('Last run 12:31'));
  });

  it('on a day read by tank, shows the tanks and their difference; an older day keeps the meter variance', async () => {
    search = new URLSearchParams('date=2026-11-18');
    serve({
      '2026-11-18': {
        ...report('2026-11-18', '2026-11-18T22:00:00Z'),
        expectedBasis: 'sales',
        status: 'DISCREPANCY',
        tank: [
          {
            product: 'GASOLINE',
            unit: 'L',
            opening: 2000,
            closing: 1900,
            sold: 62,
            delivered: 0,
            difference: -38,
            outcome: 'review',
            review_reason: 'Gasoline 38 L short',
            restocks: [],
          },
        ],
      },
      '2026-11-17': report('2026-11-17', '2026-11-17T22:00:00Z'),
    });
    const { unmount } = render(<ReconciliationPage />);
    expect(await screen.findByText('By tank')).toBeTruthy();
    expect(page()).toContain('Tank difference');
    expect(page()).toContain('1 tank to review');
    expect(page()).toContain('Gasoline 38 L short');
    expect(page()).toContain('Recorded sales; fuel checked by tank');
    expect(page()).not.toContain('Meter variance');
    unmount();

    search = new URLSearchParams('date=2026-11-17');
    render(<ReconciliationPage />);
    expect(await screen.findByText('Meter variance')).toBeTruthy();
    expect(screen.queryByText('By tank')).toBeNull();
  });

  it('gives the day and time of a run on another day, and no "so far" for a finished day', async () => {
    search = new URLSearchParams('date=2026-11-18');
    // Built by the midnight run that closed the 18th: 00:00 on the 19th in Kigali.
    serve({ '2026-11-18': report('2026-11-18', '2026-11-18T22:00:00Z') });
    render(<ReconciliationPage />);
    expect(await screen.findByText('Recorded revenue')).toBeTruthy();
    expect(page()).toContain('Wednesday 18 November 2026 · Last run Thu 19 Nov, 00:00');
    expect(page()).not.toContain('2026, so far');
    expect(page()).toContain('A report day runs from midnight to midnight Kigali time.');
  });

  it('opens on yesterday when the station has no report yet, and builds it with Reconcile now', async () => {
    serve({});
    render(<ReconciliationPage />);
    // 12:30 on 20 Nov in Kigali: yesterday is the 19th.
    await vi.waitFor(() => expect(get).toHaveBeenCalledWith('/reconciliation/s1/2026-11-19'));
    expect(await screen.findByText('Reconcile now builds this one.', { exact: false })).toBeTruthy();

    post.mockResolvedValue({ data: report('2026-11-19', '2026-11-20T10:31:00Z') });
    await userEvent.click(screen.getByRole('button', { name: 'Reconcile now' }));
    expect(post).toHaveBeenCalledWith('/reconciliation/s1/generate', {}, { params: { date: '2026-11-19' } });
    expect(await screen.findByText('Recorded revenue')).toBeTruthy();
  });

  it('counts yesterday from the Kigali day, not the UTC one, just after midnight', async () => {
    // 00:30 on 21 Nov in Kigali is still 20 Nov in UTC: yesterday is the 20th.
    vi.setSystemTime(new Date('2026-11-20T22:30:00Z'));
    serve({});
    render(<ReconciliationPage />);
    await vi.waitFor(() => expect(get).toHaveBeenCalledWith('/reconciliation/s1/2026-11-20'));
  });

  it('leaves reconciling to the company: the platform admin only reads', async () => {
    useAuthStore.setState({ user: { id: 'u9', email: 'p@x.test', name: 'Platform', role: 'SUPERADMIN' } });
    search = new URLSearchParams('date=2026-11-18');
    serve({ '2026-11-18': report('2026-11-18', '2026-11-18T22:00:00Z') });
    render(<ReconciliationPage />);
    expect(await screen.findByText('Recorded revenue')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reconcile now' })).toBeNull();
  });
});
