'use client';

import { useState, type FormEvent } from 'react';
import { Modal, Select } from 'antd';
import api from '@/lib/api';
import { Banner, TextField } from '@/components/ui';

/** A row of GET /stations. */
export interface StationRow {
  id: string;
  name: string;
  location: string | null;
  company_id: string;
  created_at: string;
  companies?: { id: string; name: string } | null;
  /** The MoMo merchant code the attendant app shows as a QR on chargers; absent on answers from before it. */
  momo_merchant_code?: string | null;
  momo_merchant_name?: string | null;
}

export const MOMO_CODE_MAX = 32;
export const MOMO_NAME_MAX = 100;

export interface MomoProblems {
  code?: string;
  name?: string;
}

/** What the API will refuse, said before it is sent: a code of digits and letters, up to 32; a name up to 100. */
export function checkMomo(code: string, name: string): MomoProblems {
  const problems: MomoProblems = {};
  const c = code.trim();
  if (c.length > MOMO_CODE_MAX) problems.code = `Keep the code to ${MOMO_CODE_MAX} characters.`;
  else if (c && !/^[A-Za-z0-9]+$/.test(c)) problems.code = 'Use digits and letters only, with no spaces.';
  if (name.trim().length > MOMO_NAME_MAX) problems.name = `Keep the name to ${MOMO_NAME_MAX} characters.`;
  return problems;
}

/**
 * The station's MoMo fields that changed, for PATCH /stations/:id; "" clears
 * one. Unchanged fields are left out, so renaming a station works on an API
 * that does not know them yet.
 */
export function momoChanges(
  station: Pick<StationRow, 'momo_merchant_code' | 'momo_merchant_name'>,
  code: string,
  name: string,
): { momo_merchant_code?: string; momo_merchant_name?: string } {
  const out: { momo_merchant_code?: string; momo_merchant_name?: string } = {};
  if (code.trim() !== (station.momo_merchant_code ?? '')) out.momo_merchant_code = code.trim();
  if (name.trim() !== (station.momo_merchant_name ?? '')) out.momo_merchant_name = name.trim();
  return out;
}

/** What the MoMo code is for, said wherever it is set. */
export const MOMO_QR_LINE = 'The attendant app shows a QR with this code for MoMo payments on chargers.';

/**
 * The station's MoMo merchant code and name, as Company → Stations and
 * Settings both ask for them. The values and problems belong to the form.
 */
export function MomoFields({
  code,
  name,
  problems,
  onCode,
  onName,
}: {
  code: string;
  name: string;
  problems: MomoProblems;
  onCode: (v: string) => void;
  onName: (v: string) => void;
}) {
  return (
    <>
      <TextField
        label="MoMo merchant code"
        value={code}
        onChange={(e) => onCode(e.target.value)}
        error={problems.code}
        hint="Digits and letters, as MTN MoMo gave it. Leave it empty to remove it."
        maxLength={MOMO_CODE_MAX}
        mono
        autoComplete="off"
        spellCheck={false}
      />
      <TextField
        label="MoMo merchant name"
        value={name}
        onChange={(e) => onName(e.target.value)}
        error={problems.name}
        hint="The name registered with MTN MoMo, shown under the QR."
        maxLength={MOMO_NAME_MAX}
        autoComplete="off"
      />
    </>
  );
}

/**
 * Add a station, or edit one: its name and address and, once it exists, the
 * MoMo merchant code and name the attendant app shows as a QR for MoMo
 * payments on chargers.
 */
export function StationModal({
  station,
  platform,
  companies,
  defaultCompany,
  onClose,
  onDone,
}: {
  station: StationRow | null;
  platform: boolean;
  companies: Array<{ id: string; name: string }>;
  defaultCompany?: string;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const [name, setName] = useState(station?.name ?? '');
  const [location, setLocation] = useState(station?.location ?? '');
  const [companyId, setCompanyId] = useState<string | undefined>(station?.company_id ?? defaultCompany);
  const [momoCode, setMomoCode] = useState(station?.momo_merchant_code ?? '');
  const [momoName, setMomoName] = useState(station?.momo_merchant_name ?? '');
  const [momoProblems, setMomoProblems] = useState<MomoProblems>({});
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (name.trim().length < 2) return setProblem('Enter the station name.');
    if (!station && !companyId) return setProblem('Choose the company it belongs to.');
    const found = station ? checkMomo(momoCode, momoName) : {};
    setMomoProblems(found);
    setProblem('');
    if (found.code || found.name) return;
    setSaving(true);
    try {
      if (station) {
        await api.patch(`/stations/${station.id}`, {
          name: name.trim(),
          location: location.trim(),
          ...momoChanges(station, momoCode, momoName),
        });
      } else await api.post('/stations', { name: name.trim(), location: location.trim(), company_id: companyId });
      onDone(station ? `${name.trim()} is updated.` : `${name.trim()} is added. Add its pumps and prices next.`);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'The station could not be saved.');
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onCancel={onClose}
      title={station ? `Edit ${station.name}` : 'Add station'}
      okText={station ? 'Save' : 'Add station'}
      onOk={() => submit()}
      confirmLoading={saving}
      destroyOnHidden
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {problem ? <Banner tone="danger" title={problem} /> : null}
        {platform && !station ? (
          <div className="flex flex-col gap-2">
            <label htmlFor="st-company" className="text-13 font-medium text-text-secondary">
              Company
            </label>
            <Select
              id="st-company"
              value={companyId}
              onChange={setCompanyId}
              showSearch
              optionFilterProp="label"
              placeholder="Choose a company"
              options={companies.map((c) => ({ value: c.id, label: c.name }))}
            />
          </div>
        ) : null}
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <TextField
          label="Address"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          hint="Street and district, as on the sign: KN 3 Rd, Nyarugenge."
        />
        {station ? (
          <section aria-labelledby="st-momo" className="flex flex-col gap-4 border-t border-border pt-4">
            <div className="flex flex-col gap-1">
              <h3 id="st-momo" className="m-0 text-14 font-semibold text-text">
                MoMo on chargers
              </h3>
              <p className="m-0 text-13 text-text-secondary">{MOMO_QR_LINE}</p>
            </div>
            <MomoFields code={momoCode} name={momoName} problems={momoProblems} onCode={setMomoCode} onName={setMomoName} />
          </section>
        ) : null}
      </form>
    </Modal>
  );
}
