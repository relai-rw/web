import { describe, expect, it } from 'vitest';
import { FILTER_KINDS, kindOf } from './kinds';

describe('notification kinds', () => {
  it('names the invoice notifications company admins receive', () => {
    expect(kindOf('invoice_drafted')).toMatchObject({ label: 'Invoice to check', tone: 'info' });
    expect(kindOf('invoice_overdue')).toMatchObject({ label: 'Invoice overdue', tone: 'danger' });
    expect(kindOf('something_new')).toMatchObject({ label: 'Notice', tone: 'neutral' });
  });

  it('names the charger notifications as dangers', () => {
    expect(kindOf('charger_offline')).toMatchObject({ label: 'Charger offline', tone: 'danger' });
    expect(kindOf('charger_fault')).toMatchObject({ label: 'Charger fault', tone: 'danger' });
    expect(FILTER_KINDS).toEqual(
      expect.arrayContaining([
        { value: 'charger_offline', label: 'Charger offline' },
        { value: 'charger_fault', label: 'Charger fault' },
      ]),
    );
  });

  it('names a finished charge as information, and lets it be filtered', () => {
    expect(kindOf('charging_finished')).toMatchObject({ label: 'Charge finished', tone: 'info' });
    expect(kindOf('charging_finished').icon).toBeTruthy();
    expect(FILTER_KINDS).toContainEqual({ value: 'charging_finished', label: 'Charge finished' });
  });

  it('names a charge not paid as a danger, and lets it be filtered', () => {
    expect(kindOf('charging_unpaid')).toMatchObject({ label: 'Charge not paid', tone: 'danger' });
    expect(kindOf('charging_unpaid').icon).toBeTruthy();
    expect(FILTER_KINDS).toContainEqual({ value: 'charging_unpaid', label: 'Charge not paid' });
  });

  it('lets them be filtered', () => {
    expect(FILTER_KINDS.slice(-2)).toEqual([
      { value: 'invoice_drafted', label: 'Invoice to check' },
      { value: 'invoice_overdue', label: 'Invoice overdue' },
    ]);
  });
});
