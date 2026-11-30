import { cx } from '@/lib/cx';

/**
 * First and last name's first letters: "Aline Uwase" is AU, "Jean Paul Habimana" JH.
 * With `max` 3, a longer name keeps its second one too, JPH, as the Attendants table
 * draws them.
 */
export function initialsOf(name: string, max: 2 | 3 = 2): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (max === 3 && words.length >= 3) return [words[0], words[1], words[words.length - 1]].map((w) => w[0]!.toUpperCase()).join('');
  const ends = words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]];
  return ends.map((w) => w[0]!.toUpperCase()).join('');
}

export interface AvatarProps {
  name: string;
  className?: string;
}

/** A 32px circle with initials. The name is given to assistive tech; the letters are hidden. */
export function Avatar({ name, className }: AvatarProps) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cx(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-12 font-semibold text-text-secondary',
        className,
      )}
    >
      <span aria-hidden>{initialsOf(name)}</span>
    </span>
  );
}
