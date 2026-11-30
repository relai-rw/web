import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InvoiceList, InvoiceRow } from './data';

const get = vi.fn();
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: vi.fn(), patch: vi.fn() } }));
let search = new URLSearchParams();
vi.mock('next/navigation', () => ({ useSearchParams: () => search, useRouter: () => ({ push: vi.fn() }) }));

const { useAuthStore } = await import('@/store/auth-store');
const { default: InvoicesPage } = await import('@/app/(dashboard)/invoices/page');

const row = (over: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id: 'i1', number: 'INV-00012', customer: { id: 'c1', name: 'Kivu Logistics Ltd' }, period_start: '2026-11-01', period_end: '2026-11-30',
  status: 'issued', overdue: true, sales_count: 42, total: 1250000, vat_amount: 190678, paid_amount: 0, due_on: '2026-11-15',
  issued_at: '2026-11-01T07:00:00Z', emailed_at: null, emailed_to: null, created_at: '2026-11-01T00:05:00Z', auto: true, ...over,
});
const list = (rows: InvoiceRow[], totals = { drafts: 2, outstanding: 3400000, overdue: 1250000, overdue_count: 1 }): { data: InvoiceList } => ({
  data: { data: rows, pagination: { page: 1, limit: 20, total: rows.length, total_pages: 1 }, totals },
});

beforeEach(() => {
  get.mockReset();
  search = new URLSearchParams();
  useAuthStore.setState({ user: { id: 'u1', email: 'm@x.test', name: 'Claudine Mukamana', role: 'MANAGER', companyId: 'co1' } });
});

describe('Invoices page', () => {
  it('shows the figures and open invoices, and filters by status', async () => {
    get.mockResolvedValue(list([row()]));
    render(<InvoicesPage />);
    expect(await screen.findByRole('button', { name: 'INV-00012' })).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/invoices', { params: { status: 'open', page: 1, limit: 20 } });
    const figures = screen.getByRole('region', { name: 'Key figures' });
    expect(figures.textContent).toContain('3,400,000');
    expect(figures.textContent).toContain('1 invoice past the due date');
    expect(figures.textContent).toContain('A company admin checks and issues them');
    expect(screen.getByText('Showing 1 of 1 invoice')).toBeTruthy();

    get.mockResolvedValue(list([]));
    await userEvent.click(screen.getByText('Overdue', { selector: '.ant-segmented-item-label' }));
    expect(await screen.findByText('Nothing overdue')).toBeTruthy();
    expect(get).toHaveBeenLastCalledWith('/invoices', { params: { status: 'overdue', page: 1, limit: 20 } });
    await userEvent.click(screen.getByRole('button', { name: 'Show open invoices' }));
    expect(get).toHaveBeenLastCalledWith('/invoices', { params: { status: 'open', page: 1, limit: 20 } });
  });

  it('opens the invoice a link names, read only for a station manager', async () => {
    search = new URLSearchParams('invoice=i1');
    get.mockImplementation((url: string) =>
      Promise.resolve(
        url === '/invoices'
          ? list([row()])
          : { data: { ...row(), customer: { id: 'c1', name: 'Kivu Logistics Ltd', kind: 'company', email: null, tin: null, phone: null }, void_reason: null, voided_at: null, lines: [], payments: [] } },
      ),
    );
    render(<InvoicesPage />);
    const panel = await screen.findByRole('dialog', { name: 'INV-00012' });
    await within(panel).findByText('Sales on this invoice');
    expect(within(panel).getByRole('button', { name: 'Download PDF' })).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: 'Record payment' })).toBeNull();
  });

  it('says when the list cannot be loaded, with a way to try again', async () => {
    get.mockRejectedValueOnce(new Error('Network Error'));
    render(<InvoicesPage />);
    expect(await screen.findByText('Invoices could not be loaded.')).toBeTruthy();
    get.mockResolvedValue(list([], { drafts: 0, outstanding: 0, overdue: 0, overdue_count: 0 }));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No open invoices')).toBeTruthy();
  });
});
