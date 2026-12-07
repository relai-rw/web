'use client';

import { useState, type FormEvent } from 'react';
import { Modal, Select } from 'antd';
import api from '@/lib/api';
import { Banner, TextField } from '@/components/ui';
import { formatRwandaPhone, isValidRwandaPhone, normalizeRwandaPhone } from '@/lib/phone';

/** A row of GET /stations. */
export interface StationRow {
  id: string;
  name: string;
  location: string | null;
  company_id: string;
  created_at: string;
  companies?: { id: string; name: string } | null;
  /** Where customers pay the station by MoMo; absent on answers from before each field. */
  momo_merchant_code?: string | null;
  momo_merchant_name?: string | null;
  /** "+2507XXXXXXXX". */
  momo_merchant_phone?: string | null;
}

export const MOMO_CODE_MAX = 32;
export const MOMO_NAME_MAX = 100;

/** The MoMo fields as typed. */
export interface MomoValues {
  code: string;
  phone: string;
  name: string;
}

export interface MomoProblems {
  code?: string;
  phone?: string;
  name?: string;
}

type MomoStation = Pick<StationRow, 'momo_merchant_code' | 'momo_merchant_name' | 'momo_merchant_phone'>;

/** A station's MoMo fields as the form shows them: the number as people write it. */
export function momoValuesOf(station: MomoStation | null): MomoValues {
  return {
    code: station?.momo_merchant_code ?? '',
    phone: formatRwandaPhone(station?.momo_merchant_phone ?? ''),
    name: station?.momo_merchant_name ?? '',
  };
}

/**
 * What the API will refuse, said before it is sent: a code of digits and
 * letters, up to 32; a Rwandan mobile number; a name up to 100. Empty is fine.
 */
export function checkMomo({ code, phone, name }: MomoValues): MomoProblems {
  const problems: MomoProblems = {};
  const c = code.trim();
  if (c.length > MOMO_CODE_MAX) problems.code = `Keep the code to ${MOMO_CODE_MAX} characters.`;
  else if (c && !/^[A-Za-z0-9]+$/.test(c)) problems.code = 'Use digits and letters only, with no spaces.';
  if (phone.trim() && !isValidRwandaPhone(phone)) problems.phone = 'Enter a Rwandan mobile number, like 078 812 3456.';
  if (name.trim().length > MOMO_NAME_MAX) problems.name = `Keep the name to ${MOMO_NAME_MAX} characters.`;
  return problems;
}

export const momoHasProblems = (p: MomoProblems) => Boolean(p.code || p.phone || p.name);

type MomoPatch = { momo_merchant_code?: string; momo_merchant_phone?: string; momo_merchant_name?: string };

/**
 * The station's MoMo fields that changed, for PATCH /stations/:id; "" clears
 * one, and the number goes as +2507XXXXXXXX. Unchanged fields are left out,
 * so renaming a station works on an API that does not know them yet.
 */
export function momoChanges(station: MomoStation, { code, phone, name }: MomoValues): MomoPatch {
  const out: MomoPatch = {};
  if (code.trim() !== (station.momo_merchant_code ?? '')) out.momo_merchant_code = code.trim();
  const number = phone.trim() ? normalizeRwandaPhone(phone) : '';
  if (number !== (station.momo_merchant_phone ?? '')) out.momo_merchant_phone = number;
  if (name.trim() !== (station.momo_merchant_name ?? '')) out.momo_merchant_name = name.trim();
  return out;
}

/** What the MoMo fields are for, said wherever they are set. */
export const MOMO_QR_LINE =
  'When a customer pays by MoMo, at a pump or a charger, the attendant app shows where to pay, with a QR that dials the payment for the amount: *182*8*1*code*amount# for a merchant code, *182*1*1*number*amount# for a MoMo number. Give a code, a number, or both; with both, the QR pays the code.';

/**
 * The station's MoMo merchant code, number and name, as Company → Stations and
 * Settings both ask for them. The values and problems belong to the form.
 */
export function MomoFields({
  values,
  problems,
  onChange,
}: {
  values: MomoValues;
  problems: MomoProblems;
  onChange: (next: MomoValues) => void;
}) {
  return (
    <>
      <TextField
        label="MoMo merchant code"
        value={values.code}
        onChange={(e) => onChange({ ...values, code: e.target.value })}
        error={problems.code}
        hint="Digits and letters, as MTN MoMo gave it. Leave it empty to remove it."
        maxLength={MOMO_CODE_MAX}
        mono
        autoComplete="off"
        spellCheck={false}
      />
      <TextField
        label="MoMo number"
        value={values.phone}
        onChange={(e) => onChange({ ...values, phone: e.target.value })}
        error={problems.phone}
        hint="The mobile number customers send MoMo to. Leave it empty to remove it."
        placeholder="078 812 3456"
        inputMode="tel"
        maxLength={20}
        mono
        autoComplete="off"
      />
      <TextField
        label="MoMo merchant name"
        value={values.name}
        onChange={(e) => onChange({ ...values, name: e.target.value })}
        error={problems.name}
        hint="The name registered with MTN MoMo, so the customer can check it before paying."
        maxLength={MOMO_NAME_MAX}
        autoComplete="off"
      />
    </>
  );
}

/**
 * Add a station, or edit one: its name and address and, once it exists, where
 * customers pay it by MoMo, which the attendant app shows for MoMo payments.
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
  const [momo, setMomo] = useState<MomoValues>(() => momoValuesOf(station));
  const [momoProblems, setMomoProblems] = useState<MomoProblems>({});
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (name.trim().length < 2) return setProblem('Enter the station name.');
    if (!station && !companyId) return setProblem('Choose the company it belongs to.');
    const found = station ? checkMomo(momo) : {};
    setMomoProblems(found);
    setProblem('');
    if (momoHasProblems(found)) return;
    setSaving(true);
    try {
      if (station) {
        await api.patch(`/stations/${station.id}`, {
          name: name.trim(),
          location: location.trim(),
          ...momoChanges(station, momo),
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
                MoMo payments
              </h3>
              <p className="m-0 text-13 text-text-secondary">{MOMO_QR_LINE}</p>
            </div>
            <MomoFields values={momo} problems={momoProblems} onChange={setMomo} />
          </section>
        ) : null}
      </form>
    </Modal>
  );
}
