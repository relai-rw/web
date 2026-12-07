import type { ReactNode } from 'react';
import { CircleCheck, Info, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { cx } from '@/lib/cx';
import { focusRing } from './focus';

export type BannerTone = 'success' | 'warning' | 'danger' | 'info';

const TONE: Record<BannerTone, { box: string; text: string; icon: LucideIcon }> = {
  success: { box: 'bg-success-tint', text: 'text-success', icon: CircleCheck },
  warning: { box: 'bg-warning-tint', text: 'text-warning', icon: TriangleAlert },
  danger: { box: 'bg-danger-tint', text: 'text-danger', icon: TriangleAlert },
  info: { box: 'bg-info-tint', text: 'text-info', icon: Info },
};

export interface BannerProps {
  tone: BannerTone;
  title: string;
  children?: ReactNode;
  /** Replaces the tone's icon, for example CloudOff for an unsynced sale. */
  icon?: LucideIcon;
  action?: { label: string; onClick: () => void };
  /** Shows a cross that closes the banner; the page decides how long it stays closed. */
  onDismiss?: () => void;
  className?: string;
}

/**
 * Reports system state. Danger is announced at once (role="alert"); the rest
 * politely (role="status"). The icon and the action sit on the title's line, and
 * the action is underlined, as the design draws them. A banner the page lets
 * people close ends with a cross.
 */
export function Banner({ tone, title, children, icon, action, onDismiss, className }: BannerProps) {
  const t = TONE[tone];
  const Icon = icon ?? t.icon;
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx('flex items-start gap-3 rounded-control px-4 py-3', t.box, className)}
    >
      <Icon size={18} aria-hidden className={cx('shrink-0', t.text)} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className={cx('m-0 text-14 font-semibold', t.text)}>{title}</p>
        {children ? <div className="text-13 text-text-secondary">{children}</div> : null}
      </div>
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          className={cx(
            'mt-px shrink-0 cursor-pointer rounded-badge border-0 bg-transparent p-0 text-13 font-semibold underline underline-offset-2',
            t.text,
            focusRing,
          )}
        >
          {action.label}
        </button>
      ) : null}
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close"
          title="Close"
          className={cx(
            '-my-0.5 -mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-badge border-0 bg-transparent p-0 opacity-80 hover:opacity-100',
            t.text,
            focusRing,
          )}
        >
          <X size={16} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
