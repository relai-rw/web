import { describe, expect, it } from 'vitest';
import { FILTER_KINDS, kindOf } from './kinds';

describe('notification kinds', () => {
  it('names the invoice notifications company admins receive', () => {
    expect(kindOf('invoice_drafted')).toMatchObject({ label: 'Invoice to check', tone: 'info' });
    expect(kindOf('invoice_overdue')).toMatchObject({ label: 'Invoice overdue', tone: 'danger' });
    expect(kindOf('something_new')).toMatchObject({ label: 'Notice', tone: 'neutral' });
  });

  it('lets them be filtered', () => {
    expect(FILTER_KINDS.slice(-2)).toEqual([
      { value: 'invoice_drafted', label: 'Invoice to check' },
      { value: 'invoice_overdue', label: 'Invoice overdue' },
    ]);
  });
});
