import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

export interface TagProps {
  /** The mark colour, a token: `var(--product-gasoline)`, `var(--pay-momo)`. */
  color: string;
  children: ReactNode;
  /** sm trims the inner spacing, for a dual pump's two tags in a narrow row. */
  size?: 'md' | 'sm';
  className?: string;
}

/**
 * A product or payment marker. The colour sits in the 8px dot only; the label
 * stays in the text colour, so every tag passes contrast whatever its colour.
 */
export function Tag({ color, children, size = 'md', className }: TagProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-chip border border-border bg-surface py-1 font-mono text-11 leading-none font-medium tracking-p50 text-text uppercase',
        size === 'sm' ? 'gap-1 px-1.5' : 'gap-1.5 px-2',
        className,
      )}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}
