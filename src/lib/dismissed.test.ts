import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { DISMISSED_KEY, DISMISSED_LIMIT, readDismissed, useDismissed, withDismissed } from './dismissed';

beforeEach(() => window.localStorage.clear());

describe('closed banners', () => {
  it('stay closed after a reload, in this browser', () => {
    const first = renderHook(() => useDismissed());
    expect(first.result.current.isDismissed('report:r1')).toBe(false);
    act(() => first.result.current.dismiss('report:r1', 'report:r2'));
    expect(first.result.current.isDismissed('report:r2')).toBe(true);

    const again = renderHook(() => useDismissed());
    expect(again.result.current.isDismissed('report:r1')).toBe(true);
    // News under a new key shows again.
    expect(again.result.current.isDismissed('report:r3')).toBe(false);
  });

  it('keeps each key once and only the newest', () => {
    expect(withDismissed(['a'], ['a', 'b', 'b'])).toEqual(['a', 'b']);
    const many = Array.from({ length: DISMISSED_LIMIT }, (_, i) => `k${i}`);
    expect(withDismissed(many, ['new'])).toHaveLength(DISMISSED_LIMIT);
    expect(withDismissed(many, ['new']).at(-1)).toBe('new');
    expect(withDismissed(many, ['new'])[0]).toBe('k1');
  });

  it('treats unreadable storage as nothing closed', () => {
    window.localStorage.setItem(DISMISSED_KEY, '{not json');
    expect(readDismissed()).toEqual([]);
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(['a', 3, null]));
    expect(readDismissed()).toEqual(['a']);
  });
});
