import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface EmptyStateProps {
  icon: LucideIcon;
  /** What is missing, in a few words: "No deliveries or counts yet". */
  title: string;
  /** What fills it, or why it is empty. */
  children?: ReactNode;
  /** At most one action, usually the button that fills it. */
  action?: ReactNode;
}

/**
 * Stands in for a list or panel with nothing in it: the subject's icon on a
 * muted tile, a short title and what to do next, centred in the space the
 * content would take.
 */
export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
      <span className="grid size-11 place-items-center rounded-card bg-surface-muted text-text-secondary">
        <Icon size={20} aria-hidden />
      </span>
      <div className="flex max-w-105 flex-col gap-1">
        <p className="m-0 text-15 font-semibold text-text">{title}</p>
        {children ? <p className="m-0 text-13 text-text-secondary">{children}</p> : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
