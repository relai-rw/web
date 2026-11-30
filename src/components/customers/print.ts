import { fixedColors, themedColors } from '@/theme/tokens';

/**
 * Printable member cards, voucher sheets and statements (Figma "Print / Member
 * card", "Print / Voucher sheet · A4"), as PDFs made in the browser. The QR
 * holds the same code that is printed under it, which is what the attendant's
 * scanner reads or the attendant types.
 *
 * Paper is always light, so the light theme's colours are used; the card's
 * front uses the brand's dark green. Text is set in Geist and Geist Mono,
 * embedded in the PDF (public/fonts/pdf, SIL Open Font License); if the font
 * files cannot be loaded the PDF falls back to Helvetica and Courier rather
 * than failing.
 */

const C = themedColors.light;
const F = fixedColors;
/** Blank modules around a QR code, so a scanner finds its edges. */
const QUIET_ZONE = 2;

type Pdf = Awaited<ReturnType<typeof newPdf>>;

/* ----------------------------------------------------------------- Fonts */

/** The weights the prints use: [file, family, jsPDF style]. */
const FONT_FILES = [
  ['Geist-Regular.ttf', 'Geist', 'normal'],
  ['Geist-Medium.ttf', 'Geist', 'medium'],
  ['Geist-SemiBold.ttf', 'Geist', 'bold'],
  ['GeistMono-Medium.ttf', 'GeistMono', 'normal'],
  ['GeistMono-SemiBold.ttf', 'GeistMono', 'bold'],
] as const;

let fontData: Promise<string[] | null> | null = null;

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The font files, fetched once per session. Null when they cannot be had. */
function loadFontData(): Promise<string[] | null> {
  fontData ??= Promise.all(
    FONT_FILES.map(async ([file]) => {
      const res = await fetch(`/fonts/pdf/${file}`);
      if (!res.ok) throw new Error(`${file}: ${res.status}`);
      return toBase64(await res.arrayBuffer());
    }),
  ).catch(() => {
    fontData = null;
    return null;
  });
  return fontData;
}

type Face = 'regular' | 'medium' | 'semibold' | 'mono' | 'mono-semibold';

/** Sets the text face: Geist when embedded, else the PDF's built-in faces. */
function face(doc: Pdf, f: Face) {
  const geist = (doc as Pdf & { hasGeist?: boolean }).hasGeist;
  const [family, style] =
    f === 'regular'
      ? geist ? ['Geist', 'normal'] : ['helvetica', 'normal']
      : f === 'medium'
        ? geist ? ['Geist', 'medium'] : ['helvetica', 'normal']
        : f === 'semibold'
          ? geist ? ['Geist', 'bold'] : ['helvetica', 'bold']
          : f === 'mono'
            ? geist ? ['GeistMono', 'normal'] : ['courier', 'normal']
            : geist ? ['GeistMono', 'bold'] : ['courier', 'bold'];
  doc.setFont(family, style);
}

async function newPdf(format: [number, number] | 'a4', orientation: 'landscape' | 'portrait') {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format, orientation, compress: true }) as InstanceType<typeof jsPDF> & { hasGeist?: boolean };
  const data = await loadFontData();
  if (data) {
    FONT_FILES.forEach(([file, family, style], i) => {
      doc.addFileToVFS(file, data[i]!);
      doc.addFont(file, family, style);
    });
    doc.hasGeist = true;
  }
  return doc;
}

/* ------------------------------------------------------------- Drawing */

/**
 * Draws a QR code as vector squares at (x, y), `size` mm wide. Crisp at any
 * print size, and far smaller than an image: a sheet of a hundred vouchers
 * stays well under a megabyte.
 */
async function drawQr(doc: Pdf, code: string, x: number, y: number, size: number): Promise<void> {
  const QRCode = (await import('qrcode')).default;
  const { modules } = QRCode.create(code, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  const cell = size / (n + 2 * QUIET_ZONE);
  doc.setFillColor(F['sidebar-bg']);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (modules.get(r, c)) doc.rect(x + (c + QUIET_ZONE) * cell, y + (r + QUIET_ZONE) * cell, cell + 0.01, cell + 0.01, 'F');
    }
  }
}

/** The QR on its light tile, with a rounded outline on a voucher. */
async function framedQr(doc: Pdf, code: string, x: number, y: number, size: number, outline: boolean) {
  doc.setFillColor(C.surface);
  if (outline) {
    doc.setDrawColor(F['sidebar-bg']);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, size, size, 2.6, 2.6, 'FD');
  } else {
    doc.roundedRect(x, y, size, size, 2.6, 2.6, 'F');
  }
  const pad = size * 0.1;
  await drawQr(doc, code, x + pad, y + pad, size - 2 * pad);
}

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/**
 * Fills a rounded rectangle with a straight gradient from its bottom-left
 * corner (`from`) to its top-right (`to`), as thin vector bands under a clip.
 */
function gradientRect(doc: Pdf, x: number, y: number, w: number, h: number, r: number, from: string, to: string) {
  const a = hex(from);
  const b = hex(to);
  const BANDS = 120;
  const span = w + h;
  const step = span / BANDS;
  doc.saveGraphicsState();
  doc.roundedRect(x, y, w, h, r, r, null);
  doc.clip();
  doc.discardPath();
  for (let i = 0; i < BANDS; i++) {
    const t = (i + 0.5) / BANDS;
    doc.setFillColor(...(a.map((v, k) => Math.round(v + (b[k]! - v) * t)) as [number, number, number]));
    // Each band runs at 45° from the bottom edge up to the top, further right as the colour moves on.
    // It is drawn twice as wide as its step, so the next band covers the seam between them.
    const c = i * step;
    doc.lines(
      [
        [step * 2, 0],
        [-h, -h],
        [-step * 2, 0],
      ],
      x + c,
      y + h,
      [1, 1],
      'F',
      true,
    );
  }
  doc.restoreGraphicsState();
}

/** Lucide's "fuel" icon, `size` mm square, in the current stroke colour. */
function fuelIcon(doc: Pdf, x: number, y: number, size: number) {
  const u = size / 24;
  const k = 1.105 * u;
  const at = (n: number) => n * u;
  doc.setLineWidth(2 * u);
  doc.setLineCap('round');
  doc.setLineJoin('round');
  doc.line(x + at(3), y + at(22), x + at(15), y + at(22));
  doc.line(x + at(4), y + at(9), x + at(14), y + at(9));
  // The pump: up from the base, round the top corners, back down.
  doc.lines(
    [
      [0, at(-18)],
      [0, -k, -(2 * u - k), at(-2), at(-2), at(-2)],
      [at(-6), 0],
      [-k, 0, at(-2), 2 * u - k, at(-2), at(2)],
      [0, at(18)],
    ],
    x + at(14),
    y + at(22),
    [1, 1],
    'S',
  );
  // The hose and nozzle.
  doc.lines(
    [
      [at(2), 0],
      [k, 0, at(2), 2 * u - k, at(2), at(2)],
      [0, at(2)],
      [0, k, 2 * u - k, at(2), at(2), at(2)],
      [k, 0, at(2), -(2 * u - k), at(2), at(-2)],
      [0, at(-7.17)],
      [at(-0.59), at(-1.42)],
      [at(-3.41), at(-3.41)],
    ],
    x + at(14),
    y + at(13),
    [1, 1],
    'S',
  );
  doc.setLineCap('butt');
  doc.setLineJoin('miter');
}

/** A horizontal or vertical dashed cut line, always drawn in the same direction so shared edges read as one dash. */
function cutLine(doc: Pdf, x1: number, y1: number, x2: number, y2: number) {
  doc.setDrawColor(C['text-muted']);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([1, 0.8], 0);
  doc.line(x1, y1, x2, y2);
  doc.setLineDashPattern([], 0);
}

/* ---------------------------------------------------------------- Cards */

export interface PrintableCard {
  companyName: string;
  customerName: string;
  holderName: string | null;
  plate: string | null;
  code: string;
  label: string;
}

/** A member card, front and back, at bank-card size (85.6 × 54 mm). */
export async function printCard(card: PrintableCard): Promise<void> {
  const W = 85.6;
  const H = 54;
  const R = 4;
  const doc = await newPdf([W, H], 'landscape');

  // Front: forest green to near-black, the company and a fuel pump at the top, the account at the bottom.
  gradientRect(doc, 0, 0, W, H, R, F['inverse-bg'], F['sidebar-bg']);
  doc.setTextColor(F['inverse-text']);
  face(doc, 'semibold');
  doc.setFontSize(12);
  doc.text(card.companyName, 5, 8.75, { maxWidth: W - 18 });
  doc.setDrawColor(F['inverse-accent']);
  fuelIcon(doc, W - 11.1, 4.75, 6);
  doc.setTextColor(F['inverse-accent']);
  face(doc, 'mono');
  doc.setFontSize(7);
  doc.text('MEMBER CARD', 5, 14, { charSpace: 0.45 });
  doc.setTextColor(F['inverse-text']);
  face(doc, 'semibold');
  doc.setFontSize(11.5);
  doc.text(card.customerName, 5, 42.1, { maxWidth: W - 10 });
  doc.setFontSize(8.5);
  doc.setTextColor(F['inverse-text-secondary']);
  face(doc, 'regular');
  if (card.holderName) doc.text(card.holderName, 5, 47.75, { maxWidth: W - 32 });
  face(doc, 'mono');
  doc.text(card.plate ?? card.label, W - 5.5, 47.75, { align: 'right' });

  // Back: the card's outline, the QR on white with its code, and how the card is used.
  doc.addPage([W, H], 'landscape');
  doc.setFillColor(C['surface-muted']);
  doc.setDrawColor(C.accent);
  doc.setLineWidth(0.25);
  doc.roundedRect(0.15, 0.15, W - 0.3, H - 0.3, R, R, 'FD');
  await framedQr(doc, card.code, 5, 9.25, 29.25, false);
  doc.setTextColor(C.text);
  face(doc, 'mono-semibold');
  doc.setFontSize(10);
  doc.text(card.code, 5 + 29.25 / 2, 43.75, { align: 'center' });
  const tx = 39.75;
  const tw = W - tx - 4.5;
  face(doc, 'medium');
  doc.setFontSize(7.8);
  doc.text(doc.splitTextToSize('Show this card at the pump. The attendant scans the code.', tw), tx, 16, { lineHeightFactor: 1.18 });
  doc.setTextColor(C['text-secondary']);
  face(doc, 'regular');
  doc.setFontSize(6.6);
  doc.text(
    doc.splitTextToSize(`Works at every ${card.companyName} station. Spends the account's prepaid balance, with its discount.`, tw),
    tx,
    25,
    { lineHeightFactor: 1.4 },
  );
  doc.text(doc.splitTextToSize('Lost it? Tell your account manager to stop it.', tw), tx, 36.75, { lineHeightFactor: 1.4 });

  doc.save(`card-${card.label.replace(/[^0-9]/g, '')}-${card.customerName.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`);
}

/* ------------------------------------------------------------- Vouchers */

export interface PrintableVoucherBatch {
  companyName: string;
  name: string;
  kind: 'prepaid' | 'promo';
  /** "RWF 20,000", "50 RWF off per litre", "RWF 2,000 off". */
  valueText: string;
  expiresOn: string;
  forName: string | null;
  codes: string[];
}

/** An A4 sheet of eight vouchers per page, with dashed lines to cut along. */
export async function printVoucherSheet(batch: PrintableVoucherBatch): Promise<void> {
  const doc = await newPdf('a4', 'portrait');
  const M = 9.9;
  const COLS = 2;
  const ROWS = 4;
  const TOP = 27.3;
  const TW = (210 - 2 * M) / COLS;
  const TH = 64;
  const PER = COLS * ROWS;
  const Q = 29.3;
  const pages = Math.max(1, Math.ceil(batch.codes.length / PER));
  const until = new Date(`${batch.expiresOn}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const count = `${batch.codes.length.toLocaleString('en-US')} ${batch.codes.length === 1 ? 'voucher' : 'vouchers'}`;

  for (let page = 0; page < pages; page++) {
    if (page) doc.addPage('a4', 'portrait');
    doc.setTextColor(C.text);
    face(doc, 'semibold');
    doc.setFontSize(13);
    doc.text(`${batch.companyName} · fuel vouchers`, M, 14.5);
    face(doc, 'regular');
    doc.setFontSize(9.5);
    doc.setTextColor(C['text-secondary']);
    doc.text(`${batch.name} · ${count}${batch.forName && !batch.name.includes(batch.forName) ? ` · for ${batch.forName}` : ''}`, M, 20.1, {
      maxWidth: 150,
    });
    face(doc, 'mono');
    doc.setFontSize(8);
    doc.setTextColor(C['text-muted']);
    doc.text(`PAGE ${page + 1} OF ${pages}`, 210 - M, 20.1, { align: 'right', charSpace: 0.35 });

    const onPage = batch.codes.slice(page * PER, page * PER + PER);
    const rows = Math.ceil(onPage.length / COLS);
    // The cut lines: one dashed grid, so the edges two vouchers share are a single line.
    for (let r = 0; r <= rows; r++) cutLine(doc, M, TOP + r * TH, 210 - M, TOP + r * TH);
    for (let c = 0; c <= COLS; c++) cutLine(doc, M + c * TW, TOP, M + c * TW, TOP + rows * TH);

    for (const [i, code] of onPage.entries()) {
      const x = M + (i % COLS) * TW;
      const y = TOP + Math.floor(i / COLS) * TH;
      const left = x + 5.6;
      const textWidth = TW - Q - 5.6 * 2 - 4;
      doc.setTextColor(C.text);
      face(doc, 'semibold');
      doc.setFontSize(13);
      doc.text(batch.companyName, left, y + 16.2, { maxWidth: textWidth });
      doc.setTextColor(C['accent-text']);
      face(doc, 'mono');
      doc.setFontSize(8.5);
      doc.text(batch.kind === 'prepaid' ? 'PREPAID FUEL VOUCHER' : 'PROMO VOUCHER', left, y + 22.6, { charSpace: 0.45 });
      doc.setTextColor(C.text);
      face(doc, 'mono');
      doc.setFontSize(batch.valueText.length > 12 ? 13 : 20);
      doc.text(doc.splitTextToSize(batch.valueText, textWidth), left, y + 32.5);
      face(doc, 'regular');
      doc.setFontSize(9);
      doc.setTextColor(C['text-secondary']);
      const terms = [...doc.splitTextToSize(`One sale, any ${batch.companyName} station.`, textWidth), `Valid until ${until}.`];
      doc.text(terms, left, y + 39.5, { lineHeightFactor: 1.4 });
      doc.text(batch.name, left, Math.max(y + 50.4, y + 39.5 + terms.length * 4.45), { maxWidth: textWidth });
      await framedQr(doc, code, x + TW - Q - 5.6, y + 13.8, Q, true);
      doc.setTextColor(C.text);
      face(doc, 'mono-semibold');
      doc.setFontSize(10.5);
      doc.text(code, x + TW - 5.6 - Q / 2, y + 49, { align: 'center' });
    }

    face(doc, 'regular');
    doc.setFontSize(8.5);
    doc.setTextColor(C['text-secondary']);
    doc.text('Cut along the dashed lines. Each code works once; Relai records where and when it was used.', M, TOP + rows * TH + 8.4);
  }
  doc.save(`vouchers-${batch.name.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`);
}

/* ------------------------------------------------------------ Statement */

export interface PrintableStatement {
  companyName: string;
  customerName: string;
  /** "November 2026". */
  period: string;
  opening: number;
  closing: number;
  rows: Array<{ date: string; detail: string; sub: string; quantity: string; discount: string; amount: string; balance: string }>;
}

/** jsPDF sizes in points for the statement's table: body and overline header. */
const STATEMENT_PT = 8.5;
const STATEMENT_HEAD_PT = 7;

/** A customer's statement for one period, as an A4 PDF: opening balance, each entry, closing balance. */
export async function printStatement(s: PrintableStatement): Promise<void> {
  const doc = await newPdf('a4', 'portrait');
  const autoTable = (await import('jspdf-autotable')).default;
  const M = 14;
  const rwf = (n: number) => `RWF ${Math.round(n).toLocaleString('en-US')}`;
  const geist = (doc as Pdf & { hasGeist?: boolean }).hasGeist;

  doc.setTextColor(C['text-secondary']);
  face(doc, 'regular');
  doc.setFontSize(9);
  doc.text(s.companyName, M, 16);
  doc.setTextColor(C.text);
  face(doc, 'semibold');
  doc.setFontSize(16);
  doc.text(`${s.customerName} · statement`, M, 24);
  face(doc, 'regular');
  doc.setFontSize(10);
  doc.setTextColor(C['text-secondary']);
  doc.text(`${s.period} · opened at ${rwf(s.opening)} · closed at ${rwf(s.closing)}`, M, 30.5);

  autoTable(doc, {
    startY: 37,
    margin: { left: M, right: M },
    head: [['DATE', 'DETAIL', 'LITRES OR KWH', 'DISCOUNT', 'AMOUNT', 'BALANCE']],
    body: s.rows.map((r) => [r.date, `${r.detail}${r.sub.trim() ? `\n${r.sub}` : ''}`, r.quantity, r.discount, r.amount, r.balance]),
    styles: {
      font: geist ? 'Geist' : 'helvetica',
      fontStyle: 'normal',
      fontSize: STATEMENT_PT,
      textColor: hex(C.text) as [number, number, number],
      lineColor: hex(C.border) as [number, number, number],
      lineWidth: { bottom: 0.2, top: 0, left: 0, right: 0 },
      cellPadding: { top: 2.4, bottom: 2.4, left: 2, right: 2 },
      fillColor: false,
    },
    alternateRowStyles: { fillColor: false },
    headStyles: {
      font: geist ? 'GeistMono' : 'courier',
      fontStyle: 'normal',
      fontSize: STATEMENT_HEAD_PT,
      fillColor: hex(C['surface-muted']) as [number, number, number],
      textColor: hex(C['text-muted']) as [number, number, number],
    },
    columnStyles: {
      2: { halign: 'right', font: geist ? 'GeistMono' : 'courier' },
      3: { halign: 'right', font: geist ? 'GeistMono' : 'courier' },
      4: { halign: 'right', font: geist ? 'GeistMono' : 'courier' },
      5: { halign: 'right', font: geist ? 'GeistMono' : 'courier' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index >= 2) data.cell.styles.halign = 'right';
    },
  });

  const end = (doc as Pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40;
  face(doc, 'semibold');
  doc.setFontSize(10);
  doc.setTextColor(C.text);
  doc.text(`Closing balance ${rwf(s.closing)}`, 210 - M, end + 8, { align: 'right' });
  face(doc, 'regular');
  doc.setFontSize(8);
  doc.setTextColor(C['text-muted']);
  doc.text('Amounts in RWF. Times in Kigali.', M, end + 8);
  doc.save(`${s.customerName.replace(/[^A-Za-z0-9]+/g, '-')}-statement-${s.period.replace(/\s+/g, '-')}.pdf`);
}
