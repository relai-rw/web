'use client';

import { useState, type FormEvent } from 'react';
import { Segmented } from 'antd';
import { KeyRound, Pause, Play, PlugZap } from 'lucide-react';
import { Banner, Button, StatusChip, TextField } from '@/components/ui';
import { cx } from '@/lib/cx';
import { productName } from '@/lib/product-types';
import {
  deviceLabel,
  itemState,
  setDeviceStatus,
  setupDevice,
  taxTypeLabel,
  whole,
  type DeviceItem,
  type EbmCounts,
  type EbmDevice,
} from './data';
import { answeredAt, cell, head } from './figures';

export interface DeviceDraft {
  environment: 'sandbox' | 'production';
  tin: string;
  bhf_id: string;
  dvc_srl_no: string;
}

/** What RRA will refuse anyway, said before it is sent: a nine-digit TIN, a two-digit branch, a serial. */
export function checkDevice(d: DeviceDraft): Partial<Record<keyof DeviceDraft, string>> {
  const problems: Partial<Record<keyof DeviceDraft, string>> = {};
  if (!/^\d{9}$/.test(d.tin.trim())) problems.tin = 'Enter the company’s TIN: nine digits.';
  if (!/^\d{2}$/.test(d.bhf_id.trim())) problems.bhf_id = 'Enter the branch ID RRA gave this station: two digits, like 01.';
  if (!d.dvc_srl_no.trim()) problems.dvc_srl_no = 'Enter the device serial number registered with RRA.';
  else if (d.dvc_srl_no.trim().length > 100) problems.dvc_srl_no = 'The serial number is at most 100 characters.';
  return problems;
}

/**
 * The station's EBM device: RRA's environment, the company's TIN, the
 * station's branch ID and the device serial. Saving asks RRA to accept the
 * device; RRA's key is kept encrypted on the server and never shown.
 */
export function DeviceForm({
  stationId,
  device,
  companyTin,
  canEdit,
  onSaved,
}: {
  stationId: string;
  device: EbmDevice | null;
  companyTin: string | null;
  canEdit: boolean;
  onSaved: (device: EbmDevice, message: string) => void;
}) {
  const [draft, setDraft] = useState<DeviceDraft>(() => ({
    environment: device?.environment ?? 'sandbox',
    tin: device?.tin ?? companyTin ?? '',
    bhf_id: device?.bhf_id ?? '',
    dvc_srl_no: device?.dvc_srl_no ?? '',
  }));
  // The company's TIN can arrive after the form opened.
  const [tinSeen, setTinSeen] = useState(companyTin);
  if (companyTin !== tinSeen) {
    setTinSeen(companyTin);
    if (!device && !draft.tin && companyTin) setDraft((d) => ({ ...d, tin: companyTin }));
  }
  const [problems, setProblems] = useState<Partial<Record<keyof DeviceDraft, string>>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState<'save' | 'status' | null>(null);
  const set = (patch: Partial<DeviceDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const changed =
    !device ||
    device.status === 'new' ||
    draft.environment !== device.environment ||
    draft.tin.trim() !== device.tin ||
    draft.bhf_id.trim() !== device.bhf_id ||
    draft.dvc_srl_no.trim() !== device.dvc_srl_no;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = checkDevice(draft);
    setProblems(found);
    if (Object.keys(found).length) return;
    setFailure('');
    setBusy('save');
    try {
      const saved = await setupDevice(stationId, {
        environment: draft.environment,
        tin: draft.tin.trim(),
        bhf_id: draft.bhf_id.trim(),
        dvc_srl_no: draft.dvc_srl_no.trim(),
      });
      onSaved(saved, `RRA accepted the device${saved.sdc_id ? `: SDC ID ${saved.sdc_id}` : ''}. Sales now go to RRA’s ${saved.environment}.`);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'The device could not be set up.');
    } finally {
      setBusy(null);
    }
  };

  const toggle = async () => {
    if (!device) return;
    setFailure('');
    setBusy('status');
    try {
      const next = device.status === 'paused' ? 'active' : 'paused';
      const saved = await setDeviceStatus(stationId, next);
      onSaved(
        saved,
        next === 'paused'
          ? 'Sending to RRA is paused. Sales are kept and go to RRA when you resume.'
          : 'Sending to RRA resumed. Sales made while paused are on their way.',
      );
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'It could not be changed.');
    } finally {
      setBusy(null);
    }
  };

  const label = !device ? 'Connect to RRA' : device.status === 'new' ? 'Set up again' : 'Save';

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {failure ? <Banner tone="danger" title={failure} /> : null}
      {!canEdit ? (
        <Banner tone="info" title="Only a company admin or the station’s manager can set up or change its EBM device." />
      ) : null}
      <div className="flex flex-col gap-2">
        <span id="ebm-env" className="text-13 font-medium text-text-secondary">
          Environment
        </span>
        <Segmented<'sandbox' | 'production'>
          aria-labelledby="ebm-env"
          value={draft.environment}
          disabled={!canEdit}
          onChange={(v) => set({ environment: v })}
          options={[
            { value: 'sandbox', label: 'Sandbox · testing' },
            { value: 'production', label: 'Production' },
          ]}
          className="self-start"
        />
        <p className="m-0 text-12 text-text-muted">
          Sandbox sends to RRA’s test server (sdcsandbox.rra.gov.rw). Switch to Production once RRA has certified Relai.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Company TIN"
          value={draft.tin}
          onChange={(e) => set({ tin: e.target.value })}
          error={problems.tin}
          hint="From the company’s settings"
          inputMode="numeric"
          maxLength={9}
          mono
          disabled={!canEdit}
          autoComplete="off"
        />
        <TextField
          label="Branch ID"
          value={draft.bhf_id}
          onChange={(e) => set({ bhf_id: e.target.value })}
          error={problems.bhf_id}
          hint="Given by RRA for this station. 00 is the head office"
          inputMode="numeric"
          maxLength={2}
          mono
          disabled={!canEdit}
          autoComplete="off"
        />
      </div>
      <TextField
        label="Device serial number"
        value={draft.dvc_srl_no}
        onChange={(e) => set({ dvc_srl_no: e.target.value })}
        error={problems.dvc_srl_no}
        hint="The serial number registered with RRA for this station"
        mono
        disabled={!canEdit}
        autoComplete="off"
      />
      <div className="flex items-center gap-3 rounded-control bg-surface-muted px-4 py-3 text-13 text-text-secondary">
        <KeyRound size={16} aria-hidden className="shrink-0 text-text-muted" />
        RRA’s communication key is kept encrypted on the server. It is never shown here or sent to phones.
      </div>
      {canEdit ? (
        <div className="flex flex-wrap justify-end gap-2.5">
          {device && device.status !== 'new' ? (
            <Button kind="ghost" icon={device.status === 'paused' ? Play : Pause} loading={busy === 'status'} disabled={busy === 'save'} onClick={toggle}>
              {device.status === 'paused' ? 'Resume sending' : 'Pause sending'}
            </Button>
          ) : null}
          <Button kind="primary" icon={PlugZap} htmlType="submit" loading={busy === 'save'} disabled={busy === 'status' || !changed}>
            {label}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/** What RRA answered when the device was set up, and how this month's receipts stand. */
export function ConnectionList({
  device,
  lastSigned,
  month,
}: {
  device: EbmDevice | null;
  lastSigned: string | null;
  month: EbmCounts | null;
}) {
  const state = deviceLabel(device);
  if (!device) {
    return (
      <div className="flex flex-col gap-3">
        <StatusChip tone={state.tone} className="self-start">
          {state.label}
        </StatusChip>
        <p className="m-0 text-14 text-text-secondary">
          Once the device is set up, RRA answers with the station’s SDC ID and MRC, and every sale goes to RRA as it is recorded.
        </p>
      </div>
    );
  }
  const rows: Array<[string, string]> = [
    ['SDC ID', device.sdc_id ?? '—'],
    ['MRC', device.mrc_no ?? '—'],
    ['Registered as', device.taxpr_nm ?? '—'],
    ['Last answer from RRA', lastSigned ? answeredAt(lastSigned) : device.status === 'new' ? 'Not accepted yet' : 'No receipt signed yet'],
    ['This month', month ? `${whole(month.sales_signed)} signed · ${whole(month.waiting + month.failed)} open` : '—'],
  ];
  return (
    <div className="flex flex-col">
      <StatusChip tone={state.tone} className="mb-3 self-start">
        {state.label}
      </StatusChip>
      {device.last_error && device.status === 'new' ? (
        <p className="m-0 mb-3 text-13 text-danger">RRA answered: {device.last_error}</p>
      ) : null}
      <dl className="m-0">
        {rows.map(([k, v], i) => (
          <div key={k} className={cx('flex items-center justify-between gap-4 py-3', i > 0 && 'border-t border-border')}>
            <dt className="text-14 text-text-secondary">{k}</dt>
            <dd className="m-0 text-right font-mono text-13 font-medium text-text">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The station's products as EBM items: registered with RRA, or registered with their first sale. */
export function ItemsTable({ items }: { items: DeviceItem[] }) {
  if (items.length === 0) {
    return <p className="m-0 px-5 py-10 text-center text-14 text-text-secondary">This station has no pumps or chargers yet.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-180 border-collapse">
        <thead className="bg-surface-muted">
          <tr>
            {['Product', 'EBM item code', 'Unit', 'Tax', 'Status'].map((h) => (
              <th key={h} scope="col" className={head}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((i) => {
            const state = itemState(i);
            return (
              <tr key={i.product_type}>
                <th scope="row" className={cx(cell, 'text-left text-14 font-normal whitespace-nowrap text-text')}>
                  {productName(i.product_type)}
                </th>
                <td className={cx(cell, 'font-mono text-13 text-text')}>{i.item_cd}</td>
                <td className={cx(cell, 'font-mono text-13 text-text')}>{i.qty_unit_cd}</td>
                <td className={cx(cell, 'text-14 whitespace-nowrap text-text')}>{taxTypeLabel(i.tax_type, i.tax_rate)}</td>
                <td className={cell}>
                  <StatusChip tone={state.tone}>{state.label}</StatusChip>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
