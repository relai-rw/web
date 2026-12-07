import { describe, expect, it } from 'vitest';
import { kigaliDay, lastRun, todayKigali, yesterdayKigali } from './days';

describe('report days', () => {
  it('are Kigali days, midnight to midnight', () => {
    // 23:30 in Kigali on 29 Nov is 21:30 UTC; 00:30 on 30 Nov is 22:30 UTC the evening before.
    expect(kigaliDay(Date.parse('2026-11-29T21:30:00Z'))).toBe('2026-11-29');
    expect(kigaliDay(Date.parse('2026-11-29T22:30:00Z'))).toBe('2026-11-30');
  });

  it('know today and yesterday in Kigali, not in UTC', () => {
    const half_past_midnight = Date.parse('2026-12-07T22:30:00Z'); // 00:30 on 8 Dec in Kigali
    expect(todayKigali(half_past_midnight)).toBe('2026-12-08');
    expect(yesterdayKigali(half_past_midnight)).toBe('2026-12-07');
  });

  it('say when a report was last built: the time today, the day and time before', () => {
    const now = Date.parse('2026-12-07T12:30:00Z'); // 14:30 in Kigali
    expect(lastRun('2026-12-07T10:00:00Z', now)).toBe('12:00');
    expect(lastRun('2026-12-06T22:00:00Z', now)).toBe('00:00');
    expect(lastRun('2026-12-06T21:59:00Z', now)).toBe('Sun 6 Dec, 23:59');
  });
});
