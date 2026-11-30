'use client';

import React from 'react';
import { Dropdown } from 'antd';
import { ArrowRight, Download, FileSpreadsheet, FileText, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { focusRing } from '@/components/ui/focus';
import { cx } from '@/lib/cx';
import { themedColors } from '@/theme/tokens';

/**
 * Exports are printed and filed, so they use the light theme's brand colours
 * whatever the screen shows: a forest header with cream text, and the page
 * colour on alternate rows.
 */
const BRAND = themedColors.light;
const toRgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const argb = (hex: string) => `FF${hex.slice(1).toUpperCase()}`;
/** jsPDF sizes in points: a table that fits a landscape page. */
const PDF_TABLE_PT = 8;
const PDF_TITLE_PT = 16;
const PDF_NOTE_PT = 10;

export interface ExportColumn {
  header: string;
  key: string;
}

export interface ExportFile {
  data: object[];
  columns: ExportColumn[];
  filename: string;
  /** The PDF's heading; "Relai Report" unless the page names what it exports. */
  title?: string;
}

/** Writes the rows to an Excel workbook and downloads it. */
export async function exportToExcel({ data, columns, filename }: ExportFile) {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Report');

  worksheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: 20,
  }));

  worksheet.getRow(1).font = { bold: true, color: { argb: argb(BRAND['on-primary']) } };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: argb(BRAND.primary) },
  };

  data.forEach((row) => {
    const rowData: Record<string, unknown> = {};
    const r = row as Record<string, unknown>;
    columns.forEach((col) => {
      rowData[col.key] = r[col.key] ?? '';
    });
    worksheet.addRow(rowData);
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Writes the rows to a landscape PDF table and downloads it. */
export async function exportToPdf({ data, columns, filename, title = 'Relai Report' }: ExportFile) {
  const { default: jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const doc = new jsPDF({ orientation: 'landscape' });

  doc.setFontSize(PDF_TITLE_PT);
  doc.setTextColor(...toRgb(BRAND.primary));
  doc.text(title, 14, 15);

  doc.setFontSize(PDF_NOTE_PT);
  doc.setTextColor(...toRgb(BRAND['text-muted']));
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 22);

  const headers = columns.map((c) => c.header);
  const rows = data.map((row) =>
    columns.map((col) => String((row as Record<string, unknown>)[col.key] ?? ''))
  );

  autoTable(doc, {
    head: [headers],
    body: rows,
    startY: 28,
    headStyles: {
      fillColor: toRgb(BRAND.primary),
      textColor: toRgb(BRAND['on-primary']),
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: toRgb(BRAND.bg) },
    styles: { fontSize: PDF_TABLE_PT, textColor: toRgb(BRAND.text) },
  });

  doc.save(`${filename}.pdf`);
}

interface ExportButtonProps {
  data: object[];
  columns: ExportColumn[];
  filename: string;
  /** The button's text; "Export" unless the page names what it exports. */
  label?: string;
  /** The PDF's heading; "Relai Report" by default. */
  title?: string;
  /** Fetches the rows when the export is chosen, for lists longer than the page on screen; `data` is then unused. */
  load?: () => Promise<object[]>;
  /** The button's icon; a download arrow unless the page names what it exports. */
  icon?: LucideIcon;
  /** Makes the PDF itself, for a document with its own layout (a statement), instead of the generic table. */
  onPdf?: () => void;
  /** link: the "Export →" text link a panel head uses, as on Prices. The page head keeps the outlined button. */
  look?: 'button' | 'link';
}

export default function ExportButton({
  data,
  columns,
  filename,
  label = 'Export',
  title,
  load,
  icon = Download,
  onPdf,
  look = 'button',
}: ExportButtonProps) {
  const file = async (): Promise<ExportFile> => ({ data: load ? await load() : data, columns, filename, title });

  const items = [
    {
      key: 'excel',
      icon: <FileSpreadsheet size={16} aria-hidden />,
      label: 'Excel spreadsheet',
      onClick: async () => exportToExcel(await file()),
    },
    {
      key: 'pdf',
      icon: <FileText size={16} aria-hidden />,
      label: 'PDF',
      onClick: onPdf ?? (async () => exportToPdf(await file())),
    },
  ];

  return (
    <Dropdown menu={{ items }} trigger={['click']}>
      {look === 'link' ? (
        <button
          type="button"
          className={cx(
            'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-badge border-0 bg-transparent p-0 text-13 font-medium text-link hover:underline',
            focusRing,
          )}
        >
          {label}
          <ArrowRight size={14} aria-hidden />
        </button>
      ) : (
        <Button icon={icon}>{label}</Button>
      )}
    </Dropdown>
  );
}
