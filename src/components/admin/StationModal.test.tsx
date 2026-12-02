import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const patch = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { patch: (...a: unknown[]) => patch(...a), post: (...a: unknown[]) => post(...a), get: vi.fn(), delete: vi.fn() },
}));

const { StationModal, checkMomo, momoChanges } = await import('./StationModal');
type StationRow = NonNullable<Parameters<typeof StationModal>[0]['station']>;

const station = (over: Partial<StationRow> = {}): StationRow => ({
  id: 's1',
  name: 'Kigali Central',
  location: 'KN 3 Rd, Nyarugenge',
  company_id: 'co1',
  created_at: '2026-11-01T08:00:00Z',
  momo_merchant_code: null,
  momo_merchant_name: null,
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

describe('the MoMo merchant code check', () => {
  it('takes digits and letters up to 32, and a name up to 100; empty clears them', () => {
    expect(checkMomo('', '')).toEqual({});
    expect(checkMomo(' 123456 ', 'Kigali Central Ltd')).toEqual({});
    expect(checkMomo('KGL001A', '')).toEqual({});
    expect(checkMomo('123 456', '')).toEqual({ code: 'Use digits and letters only, with no spaces.' });
    expect(checkMomo('12-34', '')).toEqual({ code: 'Use digits and letters only, with no spaces.' });
    expect(checkMomo('1'.repeat(33), '')).toEqual({ code: 'Keep the code to 32 characters.' });
    expect(checkMomo('', 'x'.repeat(101))).toEqual({ name: 'Keep the name to 100 characters.' });
  });

  it('sends only the fields that changed, with "" to clear one', () => {
    expect(momoChanges(station(), '', '')).toEqual({});
    expect(momoChanges(station(), ' 123456 ', '')).toEqual({ momo_merchant_code: '123456' });
    expect(momoChanges(station({ momo_merchant_code: '123456', momo_merchant_name: 'Kigali Central' }), '', 'Kigali Central')).toEqual({
      momo_merchant_code: '',
    });
    // A station from an API that does not know the fields yet.
    expect(momoChanges({}, '', 'Relai Kigali')).toEqual({ momo_merchant_name: 'Relai Kigali' });
  });
});

describe('editing a station', () => {
  it('shows the MoMo fields with the line about the QR on chargers', () => {
    open(station({ momo_merchant_code: '123456', momo_merchant_name: 'Kigali Central Ltd' }));
    expect(screen.getByRole('heading', { name: 'MoMo on chargers' })).toBeTruthy();
    expect(screen.getByText('The attendant app shows a QR with this code for MoMo payments on chargers.')).toBeTruthy();
    expect((screen.getByLabelText('MoMo merchant code') as HTMLInputElement).value).toBe('123456');
    expect((screen.getByLabelText('MoMo merchant name') as HTMLInputElement).value).toBe('Kigali Central Ltd');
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
