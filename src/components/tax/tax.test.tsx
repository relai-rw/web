import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceItem, EbmDevice, ProductTaxType, SaleReceipt, StationVat } from './data';

const get = vi.fn();
const post = vi.fn();
const put = vi.fn();
const patch = vi.fn();
vi.mock('@/lib/api', () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
    put: (...a: unknown[]) => put(...a),
    patch: (...a: unknown[]) => patch(...a),
  },
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/tax/receipts', useRouter: () => ({ push: vi.fn() }) }));

const data = await import('./data');
const { FilterChips, ReceiptDrawer, ReceiptPaper, ReceiptsTable, failedSummary, rangeLabel, rangeLong, drawerTitle } = await import('./receipts');
const { TaxTabs, TaxTypeTable, VatDayChart, answeredAt } = await import('./figures');
const { DeviceForm, ItemsTable, checkDevice } = await import('./settings');
const { TaxTypesTable, exampleText, changedText } = await import('./tax-types');
const { reportRows } = await import('./report');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  put.mockReset();
  patch.mockReset();
});

const NOW = Date.parse('2026-11-24T08:00:00Z'); // 10:00 on 24 November in Kigali

const receipt = (over: Partial<SaleReceipt> = {}): SaleReceipt => ({
  receipt_id: 'r1',
  transaction_id: 't1',
  station_id: 's1',
  at: '2026-11-24T07:24:00Z',
  sale_at: '2026-11-24T07:24:00Z',
  pump_number: 1,
  attendant_name: 'Aline Uwase',
  product_type: 'GASOLINE',
  quantity: 36,
  unit: 'L',
  total_amount: 58760,
  vat_amount: 8963.39,
  tax_type: 'B',
  tax_rate: 18,
  payment_method: 'MOMO',
  other_method: null,
  customer_name: null,
  card_number: null,
  voucher_code: null,
  voided_at: null,
  rcpt_ty_cd: 'S',
  status: 'signed',
  invc_no: 1398,
  cur_rcpt_no: 1398,
  tot_rcpt_no: 1415,
  result_cd: null,
  result_msg: null,
  attempts: 1,
  next_attempt_at: null,
  signed_at: '2026-11-24T07:24:13Z',
  refunds_rcpt_no: null,
  ...over,
});

describe('months and periods', () => {
  it('works out Kigali months for the API', () => {
    expect(data.monthOf(Date.parse('2026-11-30T22:30:00Z'))).toBe('2026-12');
    expect(data.monthWindow('2026-11')).toEqual({ from: '2026-10-31T22:00:00.000Z', to: '2026-11-30T21:59:59.999Z' });
    expect(data.monthLabel('2026-11')).toBe('November 2026');
    expect(data.recentMonths(NOW, 3)).toEqual(['2026-11', '2026-10', '2026-09']);
  });

  it('says how far into the month the figures go', () => {
    expect(data.periodText('2026-11', NOW)).toBe('1 to 24 November 2026');
    expect(data.periodText('2026-10', NOW)).toBe('1 to 31 October 2026');
    expect(data.periodText('2026-11', Date.parse('2026-10-31T23:00:00Z'))).toBe('1 November 2026');
    expect(data.daysSoFar('2026-12', NOW)).toBe(0);
  });

  it('names the days of a receipts list', () => {
    expect(rangeLabel({ from: '2026-11-24', to: '2026-11-24' }, NOW)).toBe('Today');
    expect(rangeLabel({ from: '2026-11-23', to: '2026-11-23' }, NOW)).toBe('Yesterday');
    expect(rangeLabel({ from: '2026-11-18', to: '2026-11-24' }, NOW)).toBe('18 Nov to 24 Nov');
    expect(rangeLong({ from: '2026-11-24', to: '2026-11-24' })).toBe('Tuesday 24 November 2026');
  });

  it('says when RRA last answered', () => {
    expect(answeredAt('2026-11-24T07:24:13Z', NOW)).toBe('09:24 today');
    expect(answeredAt('2026-11-23T16:02:00Z', NOW)).toBe('yesterday at 18:02');
  });
});

describe('tax wording', () => {
  it('labels tax types as the receipts do, with no rate for C and D', () => {
    expect(data.taxTypeLabel('B', 18)).toBe('B · 18%');
    expect(data.taxTypeLabel('A', 0)).toBe('A · exempt');
    expect(data.taxTypeLabel('C', 0)).toBe('C');
  });

  it('works an example out of a VAT-inclusive price', () => {
    expect(exampleText('GASOLINE', 18)).toBe('58,760 → VAT 8,963.39');
    expect(exampleText('EV_DC_FAST', 0)).toBe('14,630 → no VAT');
    expect(changedText(null)).toBe('Default');
    expect(changedText('2026-11-24T08:00:00Z')).toBe('24 Nov 2026');
  });
});

describe('receipt states', () => {
  it('reads each receipt as the list shows it', () => {
    expect(data.receiptState(receipt())).toMatchObject({ key: 'signed', label: 'Signed', tone: 'success' });
    expect(data.receiptState(receipt({ status: 'pending' }))).toMatchObject({ key: 'waiting', label: 'Waiting' });
    expect(data.receiptState(receipt({ status: 'sending' }))).toMatchObject({ key: 'waiting' });
    expect(data.receiptState(receipt({ status: 'failed', result_cd: '882' }))).toMatchObject({ label: 'Failed 882', tone: 'danger' });
    expect(data.receiptState(receipt({ rcpt_ty_cd: 'R' }))).toMatchObject({ key: 'refund', label: 'Refund', tone: 'neutral' });
    expect(data.receiptState(receipt({ status: 'cancelled' }))).toMatchObject({ key: 'cancelled' });
  });

  it('gives RRA’s number only once RRA signed', () => {
    expect(data.receiptNumber(receipt())).toBe('1398/1415 NS');
    expect(data.receiptNumber(receipt({ rcpt_ty_cd: 'R', cur_rcpt_no: 17, tot_rcpt_no: 1412 }))).toBe('17/1412 NR');
    expect(data.receiptNumber(receipt({ status: 'failed' }))).toBeNull();
  });

  it('says why RRA did not sign, with its code', () => {
    expect(data.rraReason({ result_cd: '894', result_msg: 'Could not reach RRA (code 894)' })).toBe('RRA could not be reached (894)');
    expect(data.rraReason({ result_cd: '882', result_msg: 'Purchase code is invalid (code 882)' })).toBe(
      'RRA said: purchase code is invalid (882)',
    );
    expect(data.rraReason({ result_cd: '910', result_msg: 'RRA refused the receipt data (code 910)' })).toBe('RRA refused the receipt data (910)');
    expect(data.rraReason({ result_cd: null, result_msg: null })).toBe('RRA has not answered yet');
  });

  it('names the customer, the card, or the sale a refund undoes', () => {
    expect(data.customerText(receipt())).toBeNull();
    expect(data.customerText(receipt({ customer_name: 'Kivu Logistics', card_number: 3 }))).toBe('Kivu Logistics · card');
    expect(data.customerText(receipt({ rcpt_ty_cd: 'R', refunds_rcpt_no: 1395 }))).toBe('Refund of 1395 · undone');
    expect(data.pointName(receipt({ product_type: 'EV_DC_FAST', pump_number: 1 }))).toBe('Charger 1');
    expect(data.pointName(receipt({ product_type: 'EV_DC_FAST', pump_number: 9, charger_name: 'Charger 8', connector_id: 2 }))).toBe('Charger 8 · connector 2');
  });

  it('sums up the sales RRA did not take in the red banner', () => {
    const rows = [
      receipt({ receipt_id: 'a', status: 'failed', product_type: 'EV_DC_FAST', at: '2026-11-24T07:02:00Z', result_cd: '882', result_msg: 'Purchase code is invalid (code 882)' }),
      receipt({ receipt_id: 'b', status: 'failed', pump_number: 2, at: '2026-11-24T06:47:00Z', result_cd: '894' }),
    ];
    expect(failedSummary(rows, 2, true)).toEqual({
      title: '2 sales did not reach RRA',
      detail: 'Charger 1 · 09:02 · RRA said: purchase code is invalid (882). Pump 2 · 08:47 · RRA could not be reached (894).',
      action: 'Retry both',
    });
    expect(failedSummary(rows.slice(0, 1), 1, true)).toMatchObject({ title: '1 sale did not reach RRA', action: 'Retry' });
    expect(failedSummary(rows, 5, true)).toMatchObject({ action: 'Retry all 5' });
    expect(failedSummary(rows, 5, true).detail).toMatch(/And 3 more\.$/);
  });

  it('gives each station of the monthly report its EBM state', () => {
    const s = (ebm: StationVat['ebm']['status'], unsigned = 0) =>
      data.stationEbm({ ebm: { status: ebm, environment: 'sandbox', bhf_id: '01' }, unsigned });
    expect(s('none')).toEqual({ label: 'Not connected', tone: 'neutral' });
    expect(s('active', 3)).toEqual({ label: '3 to sign', tone: 'warning' });
    expect(s('active')).toEqual({ label: 'All signed', tone: 'success' });
    expect(s('paused')).toMatchObject({ label: 'Paused' });
  });
});

describe('tabs and tables', () => {
  it('marks the open tab', () => {
    render(<TaxTabs />);
    expect(screen.getByRole('link', { name: 'EBM receipts' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('href')).toBe('/tax');
    expect(screen.getByRole('link', { name: 'Monthly VAT report' }).getAttribute('href')).toBe('/tax/report');
  });

  it('lists tax types in the design’s order with a total', () => {
    const t = (tax_type: 'A' | 'B' | 'C' | 'D', tax_rate: number, total: number, vat: number) => ({
      tax_type,
      tax_rate,
      sales: total ? 1 : 0,
      total,
      vat,
      excl_vat: total - vat,
    });
    render(
      <TaxTypeTable
        rows={[t('A', 0, 12160, 0), t('B', 18, 58760, 8963.39), t('C', 0, 0, 0), t('D', 0, 0, 0)]}
        totals={{ sales: 2, total: 70920, vat: 8963.39, excl_vat: 61956.61 }}
      />,
    );
    const rows = screen.getAllByRole('row').map((r) => r.textContent);
    expect(rows[1]).toBe('B · 18%58,7608,963.39');
    expect(rows[2]).toBe('A · exempt12,1600.00');
    expect(rows.at(-1)).toBe('Total70,9208,963.39');
  });

  it('draws a bar per day, today lighter, and reads them out', () => {
    const { container } = render(
      <VatDayChart
        today="2026-11-03"
        days={[
          { day: '2026-11-01', sales: 1, total: 58760, vat: 8963.39 },
          { day: '2026-11-02', sales: 0, total: 0, vat: 0 },
          { day: '2026-11-03', sales: 1, total: 11800, vat: 1800 },
        ]}
      />,
    );
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('2026-11-01 8,963.39');
    expect(container.querySelectorAll('.bg-chart-seq-2')).toHaveLength(1);
    expect(screen.getByText('1 Nov')).toBeTruthy();
  });

  it('filters receipts with counted chips', async () => {
    const onChange = vi.fn();
    render(<FilterChips value="all" counts={{ all: 46, signed: 42, waiting: 1, failed: 2, refunds: 1, cancelled: 0 }} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'All · 46' }).getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Failed · 2' }));
    expect(onChange).toHaveBeenCalledWith('failed');
  });

  it('offers the receipt, a retry or the details on each row', async () => {
    const onOpen = vi.fn();
    const onRetry = vi.fn();
    render(
      <ReceiptsTable
        rows={[
          receipt(),
          receipt({ receipt_id: 'r2', status: 'failed', result_cd: '894', cur_rcpt_no: null }),
          receipt({ receipt_id: 'r3', status: 'pending', cur_rcpt_no: null }),
          receipt({ receipt_id: 'r4', rcpt_ty_cd: 'R', total_amount: 10000, vat_amount: 1525.42, cur_rcpt_no: 17, tot_rcpt_no: 1412, refunds_rcpt_no: 1395 }),
        ]}
        oneDay
        canRetry
        retrying={null}
        onOpen={onOpen}
        onRetry={onRetry}
      />,
    );
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('1398/1415 NS')).toBeTruthy();
    expect(within(rows[4]).getByText('-10,000')).toBeTruthy();
    expect(within(rows[4]).getByText('17/1412 NR')).toBeTruthy();
    await userEvent.click(within(rows[2]).getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledWith(expect.objectContaining({ receipt_id: 'r2' }));
    await userEvent.click(within(rows[3]).getByRole('button', { name: 'Details' }));
    await userEvent.click(within(rows[1]).getByRole('button', { name: 'View receipt' }));
    expect(onOpen.mock.calls.map((c) => c[0].receipt_id)).toEqual(['r3', 'r1']);
  });
});

const printed = {
  label: 'NS' as const,
  copy: false,
  official: false,
  qr: { text: 'x', size: 21, path: 'M0 0h7v1h-7z' },
  lines: [
    { kind: 'text' as const, text: 'RWANDA REVENUE AUTHORITY', align: 'center' as const, bold: true },
    { kind: 'rule' as const },
    { kind: 'row' as const, left: 'TOTAL', right: '58,760.00', bold: true },
    { kind: 'qr' as const },
  ],
};

describe('the receipt drawer', () => {
  it('lays the receipt out from the API’s lines, with its QR code', () => {
    const { container } = render(<ReceiptPaper printed={printed} />);
    expect(screen.getByText('RWANDA REVENUE AUTHORITY')).toBeTruthy();
    expect(screen.getByText('58,760.00')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'RRA verification QR code' })).toBeTruthy();
    expect(container.querySelector('path')?.getAttribute('d')).toBe('M0 0h7v1h-7z');
  });

  const sale = { transaction_id: 't1', device: { environment: 'sandbox', sdc_id: 'SDC1', mrc_no: 'MRC1' }, deliveries: [] };

  it('prints through the API, which gives the original first and a copy after', async () => {
    get.mockResolvedValue({ data: { ...sale, receipts: [{ id: 'r1', rcpt_ty_cd: 'S', sales_ty_cd: 'N', issued_at: '2026-11-24T07:30:00Z', status: 'signed', cur_rcpt_no: 1398, tot_rcpt_no: 1415, printed }] } });
    post.mockResolvedValue({ data: { copy: true, number: '1399/1416 CS', link: 'https://api.test/api/r/abc' } });
    const tab = { location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    render(<ReceiptDrawer row={receipt()} canRetry onClose={() => {}} onRetried={() => {}} />);
    expect(drawerTitle(receipt())).toBe('Receipt 1398/1415 NS');
    await userEvent.click(await screen.findByRole('button', { name: 'Print a copy' }));
    expect(post).toHaveBeenCalledWith('/ebm/receipts/r1/print');
    await waitFor(() => expect(tab.location.href).toBe('https://api.test/api/r/abc'));
    expect(await screen.findByText('Copy 1399/1416 CS ready to print')).toBeTruthy();
    open.mockRestore();
  });

  it('sends the receipt by email through the API', async () => {
    get.mockResolvedValue({ data: { ...sale, receipts: [{ id: 'r1', rcpt_ty_cd: 'S', sales_ty_cd: 'N', issued_at: null, status: 'signed', cur_rcpt_no: 1398, tot_rcpt_no: 1415, printed }] } });
    post.mockResolvedValue({ data: { channel: 'email', copy: false, number: '1398/1415 NS', sent_to: 'c***@example.com', link: 'x', whatsapp_url: null } });
    render(<ReceiptDrawer row={receipt()} canRetry onClose={() => {}} onRetried={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Print receipt' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Send to customer' }));
    await userEvent.click(screen.getByText('Email'));
    await userEvent.type(screen.getByLabelText('Email address'), 'customer@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(post).toHaveBeenCalledWith('/ebm/receipts/r1/send', { channel: 'email', to: 'customer@example.com' });
    expect(await screen.findByText('Emailed to c***@example.com')).toBeTruthy();
  });

  it('says why a receipt is not signed and retries it', async () => {
    const failed = receipt({ status: 'failed', result_cd: '894', result_msg: 'Could not reach RRA (code 894)', cur_rcpt_no: null, attempts: 12 });
    get.mockResolvedValue({ data: { ...sale, receipts: [{ id: 'r1', rcpt_ty_cd: 'S', status: 'failed', cur_rcpt_no: null, tot_rcpt_no: null, attempts: 12 }] } });
    post.mockResolvedValue({ data: { status: 'pending' } });
    const onRetried = vi.fn();
    render(<ReceiptDrawer row={failed} canRetry onClose={() => {}} onRetried={onRetried} />);
    expect(await screen.findByText(/RRA could not be reached \(894\)\. Relai stopped trying/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(post).toHaveBeenCalledWith('/ebm/receipts/r1/retry');
    await waitFor(() => expect(onRetried).toHaveBeenCalled());
  });
});

describe('EBM settings', () => {
  const device: EbmDevice = {
    id: 'd1',
    station_id: 's1',
    environment: 'sandbox',
    tin: '102345678',
    bhf_id: '01',
    dvc_srl_no: 'RELAI-KGC-01',
    status: 'active',
    taxpr_nm: 'CITY GAS CO',
    bhf_nm: null,
    dvc_id: null,
    sdc_id: 'SDC014000231',
    mrc_no: 'WIS01009412',
    last_invc_no: 1415,
    activated_at: '2026-11-20T06:00:00Z',
    last_error: null,
    updated_at: '2026-11-20T06:00:00Z',
  };

  it('checks the details RRA will check', () => {
    expect(checkDevice({ environment: 'sandbox', tin: '1234', bhf_id: '1', dvc_srl_no: ' ' })).toEqual({
      tin: 'Enter the company’s TIN: nine digits.',
      bhf_id: 'Enter the branch ID RRA gave this station: two digits, like 01.',
      dvc_srl_no: 'Enter the device serial number registered with RRA.',
    });
    expect(checkDevice({ environment: 'sandbox', tin: '102345678', bhf_id: '01', dvc_srl_no: 'X' })).toEqual({});
  });

  it('connects a station with the company’s TIN filled in', async () => {
    put.mockResolvedValue({ data: { ...device } });
    const onSaved = vi.fn();
    render(<DeviceForm stationId="s1" device={null} companyTin="102345678" canEdit onSaved={onSaved} />);
    expect((screen.getByLabelText('Company TIN') as HTMLInputElement).value).toBe('102345678');
    await userEvent.type(screen.getByLabelText('Branch ID'), '01');
    await userEvent.type(screen.getByLabelText('Device serial number'), 'RELAI-KGC-01');
    await userEvent.click(screen.getByRole('button', { name: 'Connect to RRA' }));
    expect(put).toHaveBeenCalledWith('/ebm/devices/s1', { environment: 'sandbox', tin: '102345678', bhf_id: '01', dvc_srl_no: 'RELAI-KGC-01' });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ sdc_id: 'SDC014000231' }), expect.stringContaining('SDC ID SDC014000231')));
  });

  it('pauses sending, and shows RRA’s refusal when there is one', async () => {
    patch.mockResolvedValue({ data: { ...device, status: 'paused' } });
    const onSaved = vi.fn();
    render(<DeviceForm stationId="s1" device={device} companyTin={null} canEdit onSaved={onSaved} />);
    expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Pause sending' }));
    expect(patch).toHaveBeenCalledWith('/ebm/devices/s1', { status: 'paused' });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('lets a station manager read the device but not change it, and never shows a key', () => {
    render(<DeviceForm stationId="s1" device={device} companyTin={null} canEdit={false} onSaved={() => {}} />);
    expect(screen.getByText('Only a company admin or the station’s manager can set up or change its EBM device.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect((screen.getByLabelText('Device serial number') as HTMLInputElement).disabled).toBe(true);
    expect(document.body.textContent).toContain('never shown here');
  });

  it('lists the products registered with RRA and those still to register', () => {
    const item = (over: Partial<DeviceItem>): DeviceItem => ({
      product_type: 'GASOLINE',
      item_nm: 'Gasoline',
      item_cd: 'RW2NTLTR0000001',
      item_cls_cd: '1510150600',
      qty_unit_cd: 'LTR',
      tax_type: 'B',
      tax_rate: 18,
      registered_tax_type: 'B',
      registered_at: '2026-11-20T06:00:00Z',
      status: 'registered',
      ...over,
    });
    render(
      <ItemsTable
        items={[
          item({}),
          item({ product_type: 'EV_DC_FAST', item_cd: 'RW3NTKWT0000004', qty_unit_cd: 'KWT', tax_type: 'A', tax_rate: 0, registered_tax_type: 'A' }),
          item({ product_type: 'DIESEL', status: 'not_registered', registered_tax_type: null }),
          item({ product_type: 'EV_DC_ULTRA', tax_type: 'A', tax_rate: 0, status: 'tax_changed' }),
        ]}
      />,
    );
    const rows = screen.getAllByRole('row').map((r) => r.textContent);
    expect(rows[1]).toContain('Registered');
    expect(rows[2]).toContain('A · exemptkWh unit to confirm with RRA');
    expect(rows[3]).toContain('Registers with its first sale');
    expect(rows[4]).toContain('Registers again with its next sale');
  });
});

describe('platform tax types', () => {
  const rows: ProductTaxType[] = [
    { product_type: 'GASOLINE', tax_type: 'B', tax_rate: 18, updated_at: null },
    { product_type: 'DIESEL', tax_type: 'B', tax_rate: 18, updated_at: null },
    { product_type: 'EV_AC', tax_type: 'B', tax_rate: 18, updated_at: null },
    { product_type: 'EV_DC_FAST', tax_type: 'A', tax_rate: 0, updated_at: '2026-11-24T08:00:00Z' },
    { product_type: 'EV_DC_ULTRA', tax_type: 'A', tax_rate: 0, updated_at: '2026-11-24T08:00:00Z' },
  ];

  it('lists the products sold today, without AC or DC ultra charging, and no “to confirm”', () => {
    render(<TaxTypesTable rows={rows} onChanged={() => {}} />);
    const text = screen.getAllByRole('row').map((r) => r.textContent ?? '');
    expect(screen.getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['Gasoline', 'Diesel', 'EV charging']);
    expect(document.body.textContent).not.toMatch(/AC|ultra|to confirm/);
    expect(text[3]).toContain('14,630 → no VAT');
  });

  it('changes a tax type only once it is confirmed', async () => {
    patch.mockResolvedValue({ data: { product_type: 'DIESEL', tax_type: 'A', tax_rate: 0, updated_at: '2026-11-24T09:00:00Z' } });
    const onChanged = vi.fn();
    render(<TaxTypesTable rows={rows} onChanged={onChanged} />);
    await userEvent.click(screen.getByLabelText('Tax type of Diesel'));
    await waitFor(() => expect(document.querySelector('.ant-select-item-option[title="A · exempt"]')).toBeTruthy());
    await userEvent.click(document.querySelector('.ant-select-item-option[title="A · exempt"]') as HTMLElement);
    expect(patch).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog', { name: 'Change the tax type' }).textContent).toContain('Every new sale takes it at once');
    await userEvent.click(screen.getByRole('button', { name: 'Change tax type' }));
    expect(patch).toHaveBeenCalledWith('/tax-types/DIESEL', { tax_type: 'A' });
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.anything(), 'Diesel is now A · exempt for new sales. Past sales keep B · 18%.'));
  });
});

describe('the monthly report export', () => {
  it('puts every section in one table for the accountant', () => {
    const rows = reportRows({
      month: '2026-11',
      from: '',
      to: '',
      complete: false,
      totals: { sales: 3, total: 144095, vat: 20125.68, excl_vat: 123969.32 },
      refunds: { receipts: 1, total: 10000, vat: 1525.42 },
      by_tax_type: [
        { tax_type: 'A', tax_rate: 0, sales: 1, total: 12160, vat: 0, excl_vat: 12160 },
        { tax_type: 'B', tax_rate: 18, sales: 2, total: 131935, vat: 20125.68, excl_vat: 111809.32 },
        { tax_type: 'C', tax_rate: 0, sales: 0, total: 0, vat: 0, excl_vat: 0 },
        { tax_type: 'D', tax_rate: 0, sales: 0, total: 0, vat: 0, excl_vat: 0 },
      ],
      by_station: [
        { station_id: 's1', name: 'Kigali Central', ebm: { status: 'active', environment: 'sandbox', bhf_id: '01' }, sales: 3, total: 144095, vat: 20125.68, excl_vat: 123969.32, unsigned: 1 },
      ],
      unsigned: { total: 1, data: [{ ...receipt({ status: 'failed', result_cd: '894' }), station_name: 'Kigali Central' }] },
    });
    expect(rows.map((r) => [r.section, r.name])).toEqual([
      ['By tax type', 'B · 18%'],
      ['By tax type', 'A · exempt'],
      ['By tax type', 'C'],
      ['By tax type', 'D'],
      ['By tax type', 'Total'],
      ['By station', 'Kigali Central'],
      ['Refunds', '1 refund receipts'],
      ['Not yet signed by RRA', '24 Nov 09:24 · Kigali Central · Pump 1'],
    ]);
    expect(rows[5]).toMatchObject({ branch: '01', vat: '20,125.68', note: '1 to sign' });
    expect(rows[7].note).toBe('RRA could not be reached (894)');
  });
});
