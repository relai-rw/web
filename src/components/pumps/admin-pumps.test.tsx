import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const get = vi.fn();
const post = vi.fn();
const patch = vi.fn();
vi.mock('@/lib/api', () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
    patch: (...a: unknown[]) => patch(...a),
    delete: vi.fn(),
  },
}));

const { default: AdminPumpsPage } = await import('@/app/(admin)/admin/pumps/page');

const pumps = [
  { id: 'p1', station_id: 's1', pump_number: 1, product_type: 'GASOLINE', product_types: ['GASOLINE', 'DIESEL'], status: 'active', connector_type: null, power_kw: null },
  { id: 'p4', station_id: 's1', pump_number: 4, product_type: 'EV_DC_ULTRA', product_types: ['EV_DC_ULTRA'], status: 'active', connector_type: 'CCS', power_kw: 180 },
];

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  patch.mockReset();
  get.mockImplementation(async (url: string) => {
    if (url === '/stations') return { data: { data: [{ id: 's1', name: 'Kicukiro' }] } };
    if (url === '/pumps') return { data: { data: pumps } };
    if (url === '/pumps/next-number') return { data: { nextNumber: 5 } };
    return { data: {} };
  });
});

const options = async () => {
  await userEvent.click(screen.getByRole('combobox', { name: 'What it sells' }));
  return [...document.querySelectorAll('.ant-select-item-option')].map((o) => o.textContent);
};

describe('the platform admin’s Pumps and chargers page', () => {
  it('adds a fuel pump only, and says a charger is added with Connect a charger', async () => {
    post.mockResolvedValue({ data: {} });
    render(<AdminPumpsPage />);
    await screen.findByText('Charger 4');
    await userEvent.click(screen.getByRole('button', { name: 'Add a pump' }));

    expect(await screen.findByText(/An EV charger is added with/)).toBeTruthy();
    expect(await options()).toEqual(['Gasoline and diesel', 'Gasoline', 'Diesel']);
    expect(screen.queryByRole('combobox', { name: 'Connector' })).toBeNull();
    expect(screen.queryByRole('spinbutton', { name: 'Rated power (kW)' })).toBeNull();

    await userEvent.click(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Station' }));
    await userEvent.click(await screen.findByTitle('Kicukiro'));
    await waitFor(() => expect(screen.getByRole('spinbutton', { name: 'Number' })).toHaveProperty('value', '5'));
    await userEvent.click(screen.getByRole('button', { name: 'Add pump' }));
    expect(post).toHaveBeenCalledWith('/pumps', { station_id: 's1', pump_number: 5, product_types: ['GASOLINE', 'DIESEL'] });
  });

  it('keeps a fuel pump to fuel when editing it', async () => {
    render(<AdminPumpsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Pump 1' }));
    expect(await options()).toEqual(['Gasoline and diesel', 'Gasoline', 'Diesel']);
    expect(screen.queryByText(/An EV charger is added with/)).toBeNull();
  });

  it('still edits a charger set up by hand, with its connector and power, offering EV charging in place of DC ultra', async () => {
    render(<AdminPumpsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Charger 4' }));
    expect(screen.getByTitle('EV · DC ultra (no longer offered)')).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: 'Rated power (kW)' })).toHaveProperty('value', '180');
    expect(screen.getByTitle('CCS2')).toBeTruthy();
    expect(await options()).toEqual(['EV charging', 'EV · DC ultra (no longer offered)']);
  });
});
