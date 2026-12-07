import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const get = vi.fn();
const patch = vi.fn();
vi.mock('@/lib/api', () => ({
  default: { get: (...a: unknown[]) => get(...a), patch: (...a: unknown[]) => patch(...a), post: vi.fn(), delete: vi.fn() },
}));

const { useAuthStore } = await import('@/store/auth-store');
const { useStationStore } = await import('@/store/station-store');
const { default: SettingsPage } = await import('@/app/(dashboard)/settings/page');

const kicukiro = { id: 's1', companyId: 'c1', name: 'Kicukiro', location: '', isActive: true, createdAt: '', updatedAt: '' };

const respond = (momo: { momo_merchant_code: string | null; momo_merchant_name: string | null; momo_merchant_phone?: string | null }) =>
  get.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { id: 'm1', name: 'Grace Ineza', email: 'grace@relai.rw', phone: null } };
    if (url === '/stations/s1') return { data: { id: 's1', name: 'Kicukiro', location: '', company_id: 'c1', created_at: '', ...momo } };
    return { data: {} };
  });

const as = (role: string, station: typeof kicukiro | null = kicukiro) => {
  useAuthStore.setState({ user: { id: 'm1', name: 'Grace Ineza', email: 'grace@relai.rw', role } as never });
  useStationStore.setState({ currentStation: station });
};

const panel = async () => within(await screen.findByRole('region', { name: 'MoMo payments' }));

beforeEach(() => {
  get.mockReset();
  patch.mockReset();
});

describe('MoMo payments on the Settings page', () => {
  it('lets a station manager set the code and name of the station chosen in the sidebar', async () => {
    as('MANAGER');
    respond({ momo_merchant_code: null, momo_merchant_name: null });
    patch.mockResolvedValue({ data: {} });
    render(<SettingsPage />);
    expect(screen.getByText('Your account and this station’s payment settings')).toBeTruthy();
    const p = await panel();
    expect(p.getByText('Kicukiro')).toBeTruthy();
    expect(p.getByText(/the attendant app shows where to pay/)).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/stations/s1');
    const save = p.getByRole('button', { name: 'Save MoMo settings' });
    expect(save.hasAttribute('disabled')).toBe(true);

    await userEvent.type(await p.findByLabelText('MoMo merchant code'), ' 123456 ');
    await userEvent.type(p.getByLabelText('MoMo merchant name'), 'Kicukiro Energy Ltd');
    await userEvent.click(save);
    expect(patch).toHaveBeenCalledWith('/stations/s1', { momo_merchant_code: '123456', momo_merchant_name: 'Kicukiro Energy Ltd' });
    expect(await p.findByText('The MoMo settings are saved.')).toBeTruthy();
    expect((p.getByLabelText('MoMo merchant code') as HTMLInputElement).value).toBe('123456');
  });

  it('clears the code by sending ""', async () => {
    as('ADMIN');
    respond({ momo_merchant_code: '123456', momo_merchant_name: 'Kicukiro Energy Ltd' });
    patch.mockResolvedValue({ data: {} });
    render(<SettingsPage />);
    const p = await panel();
    const code = await p.findByDisplayValue('123456');
    await userEvent.clear(code);
    await userEvent.click(p.getByRole('button', { name: 'Save MoMo settings' }));
    expect(patch).toHaveBeenCalledWith('/stations/s1', { momo_merchant_code: '' });
    expect(await p.findByText('The MoMo settings are saved. With no code or number, the app cannot show where to pay.')).toBeTruthy();
  });

  it('takes a MoMo number instead of a code, sent as +2507… and shown as people write it', async () => {
    as('MANAGER');
    respond({ momo_merchant_code: '123456', momo_merchant_name: 'Aline Uwase', momo_merchant_phone: null });
    patch.mockResolvedValue({ data: {} });
    render(<SettingsPage />);
    const p = await panel();
    await userEvent.clear(await p.findByDisplayValue('123456'));
    await userEvent.type(p.getByLabelText('MoMo number'), '0788123456');
    await userEvent.click(p.getByRole('button', { name: 'Save MoMo settings' }));
    expect(patch).toHaveBeenCalledWith('/stations/s1', { momo_merchant_code: '', momo_merchant_phone: '+250788123456' });
    expect(await p.findByText('The MoMo settings are saved. With no merchant code, the app shows the number and a QR that pays it.')).toBeTruthy();
    expect((p.getByLabelText('MoMo number') as HTMLInputElement).value).toBe('078 812 3456');
    expect(p.getByRole('button', { name: 'Save MoMo settings' }).hasAttribute('disabled')).toBe(true);
  });

  it('shows a stored number, and does not count retyping it another way as a change', async () => {
    as('MANAGER');
    respond({ momo_merchant_code: null, momo_merchant_name: null, momo_merchant_phone: '+250788123456' });
    render(<SettingsPage />);
    const p = await panel();
    const number = await p.findByDisplayValue('078 812 3456');
    await userEvent.clear(number);
    await userEvent.type(number, '+250788123456');
    expect(p.getByRole('button', { name: 'Save MoMo settings' }).hasAttribute('disabled')).toBe(true);
  });

  it('checks the code before sending, and shows the API’s refusal as it gives it', async () => {
    as('MANAGER');
    respond({ momo_merchant_code: null, momo_merchant_name: null });
    render(<SettingsPage />);
    const p = await panel();
    await userEvent.type(await p.findByLabelText('MoMo merchant code'), '123 456');
    await userEvent.click(p.getByRole('button', { name: 'Save MoMo settings' }));
    expect(p.getByText('Use digits and letters only, with no spaces.')).toBeTruthy();
    expect(patch).not.toHaveBeenCalled();

    patch.mockRejectedValue(new Error('The MoMo merchant code is letters and digits only, up to 32'));
    await userEvent.clear(p.getByLabelText('MoMo merchant code'));
    await userEvent.type(p.getByLabelText('MoMo merchant code'), '123456');
    await userEvent.click(p.getByRole('button', { name: 'Save MoMo settings' }));
    expect((await p.findByRole('alert')).textContent).toBe('The MoMo merchant code is letters and digits only, up to 32');
  });

  it('is not there for an attendant, the platform admin, or with no station chosen', async () => {
    for (const [role, station] of [
      ['ATTENDANT', kicukiro],
      ['SUPERADMIN', kicukiro],
      ['MANAGER', null],
    ] as const) {
      as(role, station);
      respond({ momo_merchant_code: '123456', momo_merchant_name: null });
      const { unmount } = render(<SettingsPage />);
      await screen.findByRole('region', { name: 'Profile' });
      expect(screen.queryByRole('region', { name: 'MoMo payments' })).toBeNull();
      expect(screen.getByText('Your account')).toBeTruthy();
      expect(get).not.toHaveBeenCalledWith('/stations/s1');
      unmount();
    }
  });
});
