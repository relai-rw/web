'use client';

import { useEffect, useId, type ReactNode } from 'react';
import { DatePicker } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Calendar } from 'lucide-react';
import { cx } from '@/lib/cx';

const DAY = 'YYYY-MM-DD';
const MINUTE = 'YYYY-MM-DDTHH:mm';
/** What a typed value may also look like, after the display format: with or without the year, or as numbers. */
const TYPED_DAY = ['D MMM YYYY', 'D/M/YYYY', 'YYYY-MM-DD'];
const TYPED_MINUTE = ['D MMM YYYY, HH:mm', 'D MMM, HH:mm', 'YYYY-MM-DD HH:mm'];

export interface DateFieldProps {
  /** Always visible above the field. */
  label: string;
  /**
   * The value as a native date field holds it: "2026-11-24", or with `withTime`
   * "2026-11-24T10:15". A wall-clock value: no time zone is applied.
   */
  value: string;
  onChange: (value: string) => void;
  /** Pick a time as well as a day. */
  withTime?: boolean;
  /** The first and last day that can be picked, "YYYY-MM-DD". */
  min?: string;
  max?: string;
  /**
   * How the value reads in the field, in dayjs tokens. "D MMM YYYY" (31 Jan
   * 2027) by default; "D MMM, HH:mm" (24 Nov, 10:15) with a time. A typed
   * value may also carry the year, or be written as numbers.
   */
  format?: string;
  /** Below the field: how to fill it in. Replaced by `error` when there is one. */
  hint?: ReactNode;
  /** Below the field in the danger colour. */
  error?: ReactNode;
  id?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * A date, or a date and time, picked from a calendar (Figma "Date field"):
 * label above, the value written out as people read it, a calendar icon at the
 * end, and the hint or error below, like TextField. antd's DatePicker, styled
 * by the antd theme.
 */
export function DateField({
  label,
  value,
  onChange,
  withTime,
  min,
  max,
  format,
  hint,
  error,
  id,
  disabled,
  className,
}: DateFieldProps) {
  const auto = useId();
  const inputId = id ?? `date-${auto}`;
  const noteId = `${inputId}-note`;
  const note = error ?? hint;
  const parsed = value ? dayjs(value) : null;
  const shown = format ?? (withTime ? 'D MMM, HH:mm' : 'D MMM YYYY');
  const formats = [shown, ...(withTime ? TYPED_MINUTE : TYPED_DAY).filter((f) => f !== shown)];
  // The picker sets aria-invalid from its own parsing only; an error from the form has to be said too.
  useEffect(() => {
    document.getElementById(inputId)?.setAttribute('aria-invalid', error ? 'true' : 'false');
  });
  const outside = (d: Dayjs) => {
    const day = d.format(DAY);
    return (min !== undefined && day < min) || (max !== undefined && day > max);
  };

  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <label htmlFor={inputId} className="text-13 font-medium text-text-secondary">
        {label}
      </label>
      <DatePicker
        id={inputId}
        value={parsed?.isValid() ? parsed : null}
        onChange={(d) => onChange(d ? d.format(withTime ? MINUTE : DAY) : '')}
        showTime={withTime ? { format: 'HH:mm' } : false}
        format={formats}
        disabledDate={min !== undefined || max !== undefined ? outside : undefined}
        suffixIcon={<Calendar size={16} aria-hidden className="text-text-secondary" />}
        allowClear={false}
        disabled={disabled}
        status={error ? 'error' : undefined}
        aria-describedby={note ? noteId : undefined}
        className="w-full"
      />
      {note ? (
        <p id={noteId} className={cx('m-0 text-12', error ? 'text-danger' : 'text-text-muted')}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
