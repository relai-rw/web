import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Button } from './Button';

/**
 * A table on its own card, with no title bar (Figma list pages: Customers,
 * Vouchers): the header row sits at the top edge and a TableFooter at the
 * bottom. `label` names the region for assistive tech.
 */
export function TableCard({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={label} className={cx('min-w-0 overflow-hidden rounded-card border border-border bg-surface', className)}>
      {children}
    </section>
  );
}

export interface TableFooterProps {
  /** Rows on screen. */
  count: number;
  /** Rows that match, across every page. */
  total: number;
  /** Rows before any filter, when a filter narrows the list: "Showing 3 of 18". */
  of?: number;
  /** What the rows are, singular and plural: ['customer', 'customers']. */
  noun: readonly [string, string];
  /** Paging: the page shown, from 1, and rows per page. Previous and Next appear when there is more than one page. */
  page?: number;
  pageSize?: number;
  onPage?: (page: number) => void;
  /** Said after the count: "an expired batch can be extended from its page". */
  note?: ReactNode;
  /** Disables paging while the next page loads. */
  busy?: boolean;
}

const fmt = (n: number) => n.toLocaleString('en-US');

/** "Showing 1 to 10 of 18 customers", "Showing 4 of 6 cards". */
export function showingText({ count, total, of, noun, page, pageSize }: Omit<TableFooterProps, 'onPage' | 'note' | 'busy'>): string {
  if (pageSize && page && total > pageSize) {
    const first = (page - 1) * pageSize + 1;
    return `Showing ${fmt(first)} to ${fmt(Math.min(first + pageSize - 1, total))} of ${fmt(total)} ${noun[1]}`;
  }
  const all = of ?? total;
  return `Showing ${fmt(count)} of ${fmt(all)} ${all === 1 ? noun[0] : noun[1]}`;
}

/** The count line under a table, with Previous and Next when it pages. */
export function TableFooter({ count, total, of, noun, page = 1, pageSize, onPage, note, busy }: TableFooterProps) {
  const pages = pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  return (
    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
      <p className="m-0 text-13 text-text-secondary" aria-live="polite">
        {showingText({ count, total, of, noun, page, pageSize })}
        {note ? <> · {note}</> : null}
      </p>
      {pages > 1 && onPage ? (
        <div className="flex gap-2">
          <Button icon={ChevronLeft} disabled={page <= 1 || busy} onClick={() => onPage(page - 1)}>
            Previous
          </Button>
          <Button icon={ChevronRight} disabled={page >= pages || busy} onClick={() => onPage(page + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </footer>
  );
}
