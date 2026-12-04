import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const patch = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { patch: (...a: unknown[]) => patch(...a), post: (...a: unknown[]) => post(...a), get: vi.fn(), delete: vi.fn() },
}));

const { StationModal, checkMomo, momoChanges, momoValuesOf } = await import('./StationModal');
type StationRow = NonNullable<Parameters<typeof StationModal>[0]['station']>;

const station = (over: Partial<StationRow> = {}): StationRow => ({
  id: 's1',
  name: 'Kigali Central',
  location: 'KN 3 Rd, Nyarugenge',
  company_id: 'co1',
  created_at: '2026-11-01T08:00:00Z',
  momo_merchant_code: null,
  momo_merchant_name: null,
  momo_merchant_phone: null,
  ...over,
});

beforeEach(() => {
  patch.mockReset();
  post.mockReset();
});

const open = (s: StationRow | null, onDone = vi.fn()) => {
  render(<StationModal station={s} platform={false} companies={[]} defaultCompany="co1" onClose={vi.fn()} onDone={onDone} />);
  return onDone;
};

const v = (code = '', phone = '', name = '') => ({ code, phone, name });

describe('the MoMo fields check', () => {
  it('takes digits and letters up to 32, a Rwandan mobile number, and a name up to 100; empty clears them', () => {
    expect(checkMomo(v())).toEqual({});
    expect(checkMomo(v(' 123456 ', '', 'Kigali Central Ltd'))).toEqual({});
    expect(checkMomo(v('KGL001A'))).toEqual({});
    expect(checkMomo(v('123 456'))).toEqual({ code: 'Use digits and letters only, with no spaces.' });
    expect(checkMomo(v('12-34'))).toEqual({ code: 'Use digits and letters only, with no spaces.' });
    expect(checkMomo(v('1'.repeat(33)))).toEqual({ code: 'Keep the code to 32 characters.' });
    expect(checkMomo(v('', '', 'x'.repeat(101)))).toEqual({ name: 'Keep the name to 100 characters.' });
    for (const ok of ['078 812 3456', '0788123456', '788123456', '+250 788 123 456']) expect(checkMomo(v('', ok))).toEqual({});
    for (const wrong of ['078 812 345', '12345', '+1 415 555 0100', 'none'])
      expect(checkMomo(v('', wrong))).toEqual({ phone: 'Enter a Rwandan mobile number, like 078 812 3456.' });
  });

  it('shows a stored number as people write it', () => {
    expect(momoValuesOf(station({ momo_merchant_phone: '+250788123456' }))).toEqual(v('', '078 812 3456'));
    expect(momoValuesOf(null)).toEqual(v());
  });

  it('sends only the fields that changed, with "" to clear one and the number as +2507…', () => {
    expect(momoChanges(station(), v())).toEqual({});
    expect(momoChanges(station(), v(' 123456 '))).toEqual({ momo_merchant_code: '123456' });
    expect(momoChanges(station({ momo_merchant_code: '123456', momo_merchant_name: 'Kigali Central' }), v('', '', 'Kigali Central'))).toEqual({
      momo_merchant_code: '',
    });
    expect(momoChanges(station(), v('', '078 812 3456'))).toEqual({ momo_merchant_phone: '+250788123456' });
    expect(momoChanges(station({ momo_merchant_phone: '+250788123456' }), v('', '0788123456'))).toEqual({});
    expect(momoChanges(station({ momo_merchant_phone: '+250788123456' }), v())).toEqual({ momo_merchant_phone: '' });
    // A station from an API that does not know the fields yet.
    expect(momoChanges({}, v('', '', 'Relai Kigali'))).toEqual({ momo_merchant_name: 'Relai Kigali' });
  });
});

describe('editing a station', () => {
  it('shows the MoMo fields with the line about where they show', () => {
    open(station({ momo_merchant_code: '123456', momo_merchant_name: 'Kigali Central Ltd', momo_merchant_phone: '+250788123456' }));
    expect(screen.getByRole('heading', { name: 'MoMo payments' })).toBeTruthy();
    expect(screen.getByText(/When a customer pays by MoMo, at a pump or a charger, the attendant app shows where to pay/)).toBeTruthy();
    expect((screen.getByLabelText('MoMo merchant code') as HTMLInputElement).value).toBe('123456');
    expect((screen.getByLabelText('MoMo number') as HTMLInputElement).value).toBe('078 812 3456');
    expect((screen.getByLabelText('MoMo merchant name') as HTMLInputElement).value).toBe('Kigali Central Ltd');
  });

  it('saves a MoMo number instead of a code', async () => {
    patch.mockResolvedValue({ data: {} });
    open(station());
    await userEvent.type(screen.getByLabelText('MoMo number'), '0788 123 456');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(patch).toHaveBeenCalledWith('/stations/s1', {
      name: 'Kigali Central',
      location: 'KN 3 Rd, Nyarugenge',
      momo_merchant_phone: '+250788123456',
    });
  });

  it('says what to change before sending a number the API would refuse', async () => {
    open(station());
    await userEvent.type(screen.getByLabelText('MoMo number'), '0788 123');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter a Rwandan mobile number, like 078 812 3456.')).toBeTruthy();
    expect(screen.getByLabelText('MoMo number').getAttribute('aria-invalid')).toBe('true');
    expect(patch).not.toHaveBeenCalled();
  });

  it('saves the merchant code and name with the station', async () => {
    patch.mockResolvedValue({ data: {} });
    const onDone = open(station());
    await userEvent.type(screen.getByLabelText('MoMo merchant code'), '123456');
    await userEvent.type(screen.getByLabelText('MoMo merchant name'), 'Kigali Central Ltd');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(patch).toHaveBeenCalledWith('/stations/s1', {
      name: 'Kigali Central',
      location: 'KN 3 Rd, Nyarugenge',
      momo_merchant_code: '123456',
      momo_merchant_name: 'Kigali Central Ltd',
    });
    expect(onDone).toHaveBeenCalledWith('Kigali Central is updated.');
  });

  it('clears the code with an empty value, and leaves an unchanged name out', async () => {
    patch.mockResolvedValue({ data: {} });
    open(station({ momo_merchant_code: '123456', momo_merchant_name: 'Kigali Central Ltd' }));
    await userEvent.clear(screen.getByLabelText('MoMo merchant code'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(patch).toHaveBeenCalledWith('/stations/s1', { name: 'Kigali Central', location: 'KN 3 Rd, Nyarugenge', momo_merchant_code: '' });
  });

  it('sends no MoMo field when nothing about MoMo changed', async () => {
    patch.mockResolvedValue({ data: {} });
    open(station());
    await userEvent.clear(screen.getByLabelText('Name'));
    await userEvent.type(screen.getByLabelText('Name'), 'Kigali Centre');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(patch).toHaveBeenCalledWith('/stations/s1', { name: 'Kigali Centre', location: 'KN 3 Rd, Nyarugenge' });
  });

  it('says what to change before sending a code the API would refuse', async () => {
    open(station());
    await userEvent.type(screen.getByLabelText('MoMo merchant code'), '123 456');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Use digits and letters only, with no spaces.')).toBeTruthy();
    expect(screen.getByLabelText('MoMo merchant code').getAttribute('aria-invalid')).toBe('true');
    expect(patch).not.toHaveBeenCalled();
  });

  it('shows the API’s refusal as it gives it', async () => {
    patch.mockRejectedValue(new Error('momo_merchant_code must be letters and digits'));
    open(station());
    await userEvent.type(screen.getByLabelText('MoMo merchant code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('momo_merchant_code must be letters and digits');
  });
});

describe('adding a station', () => {
  it('asks for the name and address only; MoMo comes once it exists', async () => {
    post.mockResolvedValue({ data: {} });
    open(null);
    expect(screen.queryByLabelText('MoMo merchant code')).toBeNull();
    await userEvent.type(screen.getByLabelText('Name'), 'Musanze');
    await userEvent.click(screen.getByRole('button', { name: 'Add station' }));
    expect(post).toHaveBeenCalledWith('/stations', { name: 'Musanze', location: '', company_id: 'co1' });
  });
});
