import { useCallback, useState } from 'react';

/**
 * Banners someone closed, so they stay closed after a reload, in this browser.
 * Each is kept under a key that changes when its news changes (a pump taken out
 * of service again, a new report from an attendant), so news shows again.
 */
export const DISMISSED_KEY = 'relai_dismissed';
/** The newest closings kept; older ones belong to banners long gone. */
export const DISMISSED_LIMIT = 300;

export function readDismissed(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    // Unreadable or blocked storage: nothing is closed.
    return [];
  }
}

/** The keys after closing some more, newest last, at most DISMISSED_LIMIT. */
export function withDismissed(keys: readonly string[], more: readonly string[]): string[] {
  const added = more.filter((k, i) => !keys.includes(k) && more.indexOf(k) === i);
  return [...keys, ...added].slice(-DISMISSED_LIMIT);
}

export function useDismissed() {
  // Banners come from data loaded after the page appears, so reading storage on
  // the first render cannot disagree with the server's HTML.
  const [keys, setKeys] = useState<string[]>(readDismissed);

  const dismiss = useCallback((...more: string[]) => {
    setKeys((before) => {
      const next = withDismissed(before, more);
      try {
        window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
      } catch {
        // Storage blocked: closed until the page is reloaded.
      }
      return next;
    });
  }, []);

  const isDismissed = useCallback((key: string) => keys.includes(key), [keys]);
  return { isDismissed, dismiss };
}
