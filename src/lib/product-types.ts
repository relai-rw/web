import type { ConnectorType, ProductType, ProductUnit } from '@/types';
import { isLegacyGasolineFuelType } from '@/lib/legacy-gasoline-fuel-type';

export const PRODUCT_TYPES: ProductType[] = [
  'GASOLINE',
  'DIESEL',
  'EV_AC',
  'EV_DC_FAST',
  'EV_DC_ULTRA',
];

export const FUEL_PRODUCT_TYPES: ProductType[] = ['GASOLINE', 'DIESEL'];
export const EV_PRODUCT_TYPES: ProductType[] = ['EV_AC', 'EV_DC_FAST', 'EV_DC_ULTRA'];

/**
 * What is on sale now, in the usual order. EV charging (`EV_DC_FAST`) is the one EV
 * product. EV · AC and EV · DC ultra are no longer offered: old sales and prices
 * keep them and still show by name, but nothing new is set up with them.
 */
export const SELLABLE_PRODUCT_TYPES: ProductType[] = ['GASOLINE', 'DIESEL', 'EV_DC_FAST'];

/**
 * What a pump or charger can be set up to sell, and nothing else. Most fuel pumps
 * dispense both fuels from one meter, so that set comes first and is the default.
 * A pump is added with a fuel set only; a charger comes in with Connect a charger
 * (see `pumpProductSetChoices`).
 */
export const PUMP_PRODUCT_SETS: ReadonlyArray<readonly ProductType[]> = [
  ['GASOLINE', 'DIESEL'],
  ['GASOLINE'],
  ['DIESEL'],
  ['EV_DC_FAST'],
];

export const CONNECTOR_TYPES: ConnectorType[] = ['TYPE2', 'CCS', 'CHADEMO', 'GBT', 'TESLA'];

const CONNECTOR_LABELS: Record<ConnectorType, string> = {
  TYPE2: 'Type 2 (AC)',
  CCS: 'CCS Combo',
  CHADEMO: 'CHAdeMO',
  GBT: 'GB/T',
  TESLA: 'Tesla',
};

const PRODUCT_LABELS: Record<ProductType, string> = {
  GASOLINE: 'Gasoline',
  DIESEL: 'Diesel',
  EV_AC: 'EV · AC (retired)',
  EV_DC_FAST: 'EV charging',
  EV_DC_ULTRA: 'EV · DC ultra (retired)',
};

/** Compact label for table tags and chart axes, where the full name does not fit. */
const PRODUCT_SHORT_LABELS: Record<ProductType, string> = {
  GASOLINE: 'Gasoline',
  DIESEL: 'Diesel',
  EV_AC: 'AC',
  EV_DC_FAST: 'EV',
  EV_DC_ULTRA: 'DC ultra',
};

/**
 * Product marks, resolved from tokens so they follow the active theme.
 *
 * Deliberately separate from the accent: the accent means "interactive", so reusing
 * it to encode a product would make green mean both "electric" and "clickable".
 * Fuels are opposed hues; EV charging is green, and the retired EV products keep
 * their own greens so old sales still read apart.
 *
 * Colour is never the only encoding — deuteranopes cannot reliably separate the
 * ochre from the sage greens, so every series carries a direct label as well.
 */
const PRODUCT_COLORS: Record<ProductType, string> = {
  GASOLINE: 'var(--product-gasoline)',
  DIESEL: 'var(--product-diesel)',
  EV_AC: 'var(--product-ev-ac)',
  EV_DC_FAST: 'var(--product-ev-dc)',
  EV_DC_ULTRA: 'var(--product-ev-ultra)',
};

/** Quiet backing for a product chip, in the same theme-aware form. */
const PRODUCT_TINTS: Record<ProductType, string> = {
  GASOLINE: 'var(--surface-muted)',
  DIESEL: 'var(--surface-muted)',
  EV_AC: 'var(--surface-muted)',
  EV_DC_FAST: 'var(--surface-muted)',
  EV_DC_ULTRA: 'var(--surface-muted)',
};

/** Ant Design tag colors, which take names rather than hex values. */
const PRODUCT_TAG_COLORS: Record<ProductType, string> = {
  GASOLINE: 'orange',
  DIESEL: 'default',
  EV_AC: 'green',
  EV_DC_FAST: 'success',
  EV_DC_ULTRA: 'cyan',
};

export function isEvProductType(type: string | undefined | null): boolean {
  return String(type ?? '').toUpperCase().startsWith('EV_');
}

export function isGasolineFuelType(type: string | undefined | null): boolean {
  const u = String(type ?? '').toUpperCase();
  return u === 'GASOLINE' || isLegacyGasolineFuelType(u);
}

/** Map anything the API or a cached payload can carry onto a current product code. */
export function normalizeProductType(type: string | null | undefined): ProductType {
  const u = String(type ?? '').toUpperCase();
  if (isLegacyGasolineFuelType(u)) return 'GASOLINE';
  return (PRODUCT_TYPES as string[]).includes(u) ? (u as ProductType) : 'GASOLINE';
}

export function productLabel(type: string | undefined | null): string {
  return PRODUCT_LABELS[normalizeProductType(type)];
}

export function productShortLabel(type: string | undefined | null): string {
  return PRODUCT_SHORT_LABELS[normalizeProductType(type)];
}

export function productColor(type: string | undefined | null): string {
  return PRODUCT_COLORS[normalizeProductType(type)];
}

/**
 * Backing colour for a product chip. Use this instead of appending hex alpha to
 * `productColor` — the tokens are CSS variables, so concatenation produces garbage.
 */
export function productTint(type: string | undefined | null): string {
  return PRODUCT_TINTS[normalizeProductType(type)];
}

export function productTagColor(type: string | undefined | null): string {
  return PRODUCT_TAG_COLORS[normalizeProductType(type)];
}

export function connectorLabel(connector: string | undefined | null): string {
  const u = String(connector ?? '').toUpperCase() as ConnectorType;
  return CONNECTOR_LABELS[u] ?? (connector ? String(connector) : '');
}

export function unitForProduct(type: string | undefined | null): ProductUnit {
  return isEvProductType(type) ? 'KWH' : 'L';
}

export function unitLabel(unit: ProductUnit | string | undefined | null): string {
  return String(unit ?? 'L').toUpperCase() === 'KWH' ? 'kWh' : 'L';
}

export function unitLabelForProduct(type: string | undefined | null): string {
  return unitLabel(unitForProduct(type));
}

/** "32.4 kWh" / "25.5 L" — the number is meaningless without its unit. */
export function formatQuantity(
  quantity: number | undefined | null,
  unit: ProductUnit | string | undefined | null,
  fractionDigits = 2,
): string {
  const value = Number(quantity ?? 0);
  return `${value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: fractionDigits,
  })} ${unitLabel(unit)}`;
}

/** "RWF 420/kWh" — price is per liter for fuel, per kWh for EV. */
export function formatUnitPrice(price: number | undefined | null, unit: ProductUnit | string): string {
  return `RWF ${Number(price ?? 0).toLocaleString()}/${unitLabel(unit)}`;
}

/** The design's codes, for tags in tables: GAS, DSL, EV (and EV AC, EV ULTRA on old sales). */
const PRODUCT_CODES: Record<ProductType, string> = {
  GASOLINE: 'GAS',
  DIESEL: 'DSL',
  EV_AC: 'EV AC',
  EV_DC_FAST: 'EV',
  EV_DC_ULTRA: 'EV ULTRA',
};

/** The design's product names, for legends and lists: "EV charging". */
const PRODUCT_NAMES: Record<ProductType, string> = {
  GASOLINE: 'Gasoline',
  DIESEL: 'Diesel',
  EV_AC: 'EV · AC',
  EV_DC_FAST: 'EV charging',
  EV_DC_ULTRA: 'EV · DC ultra',
};

export function productCode(type: string | undefined | null): string {
  return PRODUCT_CODES[normalizeProductType(type)];
}

export function productName(type: string | undefined | null): string {
  return PRODUCT_NAMES[normalizeProductType(type)];
}

const PRODUCT_WORDS: Record<ProductType, string> = {
  GASOLINE: 'gasoline',
  DIESEL: 'diesel',
  EV_AC: 'EV AC',
  EV_DC_FAST: 'EV charging',
  EV_DC_ULTRA: 'EV DC ultra',
};

/** What a company sells, as a sentence lists it: "Gasoline, diesel, EV charging". */
export function productList(types: readonly string[]): string {
  const known = new Set(types.map(normalizeProductType));
  const text = PRODUCT_TYPES.filter((t) => known.has(t))
    .map((t) => PRODUCT_WORDS[t])
    .join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function isSellableProduct(type: string | undefined | null): boolean {
  return (SELLABLE_PRODUCT_TYPES as string[]).includes(String(type ?? '').toUpperCase());
}

/**
 * Products to offer in a picker or filter: what is sold now, plus `keep` when it is an
 * old one already chosen (a scheduled EV · AC change, a link to DC ultra sales), so
 * the control still names it rather than showing a raw code.
 */
export function productChoices(keep?: string | null): ProductType[] {
  if (!keep || isSellableProduct(keep)) return SELLABLE_PRODUCT_TYPES;
  const old = normalizeProductType(keep);
  return PRODUCT_TYPES.filter((t) => t === old || isSellableProduct(t));
}

/** Codes in the usual order (gasoline, diesel, then EV), each once. */
export function sortProducts(types: readonly string[]): ProductType[] {
  const known = new Set(types.map(normalizeProductType));
  return PRODUCT_TYPES.filter((t) => known.has(t));
}

/** Whatever carries a pump's product, from any endpoint, in either spelling. */
export interface PumpProductFields {
  product_types?: readonly string[] | null;
  productTypes?: readonly string[] | null;
  product_type?: string | null;
  productType?: string | null;
  fuel_type?: string | null;
  fuelType?: string | null;
}

/**
 * What a pump sells: ["GASOLINE", "DIESEL"], ["EV_DC_FAST"]. A pump keeps one meter
 * whatever it sells. Responses from before dual pumps carry only `product_type`.
 */
export function pumpProducts(pump: PumpProductFields | null | undefined): ProductType[] {
  const list = pump?.product_types ?? pump?.productTypes;
  if (list?.length) return sortProducts(list);
  return [normalizeProductType(pump?.product_type ?? pump?.productType ?? pump?.fuel_type ?? pump?.fuelType)];
}

/** "Gasoline and diesel", "EV charging": what a pump sells, where there is room for one label. */
export function productSetName(types: readonly string[]): string {
  const names = sortProducts(types).map((t, i) => (i && !isEvProductType(t) ? productName(t).toLowerCase() : productName(t)));
  if (names.length < 3) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** A set as one value for a select, and back: "GASOLINE+DIESEL". */
export function productSetKey(types: readonly string[]): string {
  return sortProducts(types).join('+');
}

export function productSetFromKey(key: string): ProductType[] {
  return sortProducts(key.split('+').filter(Boolean));
}

/**
 * The sets to offer for a pump. A new pump, or a fuel pump being edited, sells fuel
 * only: a charger is added with Connect a charger, and a fuel pump does not turn
 * into one. A charger set up by hand before that (being edited) is offered EV
 * charging, plus its own set when that is no longer offered (an EV · AC or DC
 * ultra charger), so editing it shows what it is today.
 */
export function pumpProductSetChoices(current?: readonly string[] | null): Array<{ types: ProductType[]; sellable: boolean }> {
  const charger = Boolean(current?.some(isEvProductType));
  const sets = PUMP_PRODUCT_SETS.filter((s) => s.some(isEvProductType) === charger).map((s) => ({ types: [...s], sellable: true }));
  if (!current?.length) return sets;
  const key = productSetKey(current);
  return sets.some((s) => productSetKey(s.types) === key) ? sets : [...sets, { types: sortProducts(current), sellable: false }];
}

/** "Charger 8 · connector 2": a connector of an OCPP charger, as the charge screens name it. */
export function connectorName(chargerName: string | null | undefined, connectorId: number | string): string {
  return `${chargerName?.trim() || 'Charger'} · connector ${connectorId}`;
}

/**
 * The charger a connector pump belongs to, as the API sends it: snake_case on
 * pump rows, camelCase on report lines. Absent on fuel pumps, chargers read by
 * hand, and responses from before connectors were named.
 */
export type ConnectorOfPump = {
  charger_name?: string | null;
  ocpp_connector_id?: number | null;
  chargerName?: string | null;
  connectorId?: number | null;
};

/**
 * "Pump 2" or "Charger 4". The number is the station's own: pumps and chargers
 * share one numbering, so a charger read by hand keeps the number attendants
 * pick it by. A connector of an OCPP charger is named by its charger instead,
 * "Charger 8 · connector 2", as the charge screens and the app name it.
 */
export function pointLabel(number: number | string, type: string | undefined | null, connector?: ConnectorOfPump | null): string {
  const charger = (connector?.charger_name ?? connector?.chargerName)?.trim();
  const id = connector?.ocpp_connector_id ?? connector?.connectorId;
  if (charger && id) return connectorName(charger, id);
  return `${isEvProductType(type) ? 'Charger' : 'Pump'} ${number}`;
}

/** "512.0 L", "48.0 kWh": one decimal, as meters read. */
export function formatMeter(quantity: number | undefined | null, unit: ProductUnit | string | undefined | null): string {
  const v = Number(quantity ?? 0);
  return `${v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${unitLabel(unit)}`;
}

/** A pump's index, the running total of litres on its counter: "12,345.67", two decimals as the pump shows it. */
export function formatIndex(reading: number | undefined | null): string {
  return Number(reading ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Litres worked out from an index: "512.40 L", two decimals as the index reads. */
export function formatLitres(quantity: number | undefined | null): string {
  return `${formatIndex(quantity)} L`;
}

/** The design's short connector names, for card meta: "CCS2", "Type 2". */
const CONNECTOR_SHORT: Record<ConnectorType, string> = {
  TYPE2: 'Type 2',
  CCS: 'CCS2',
  CHADEMO: 'CHAdeMO',
  GBT: 'GB/T',
  TESLA: 'Tesla',
};

export function connectorShort(connector: string | undefined | null): string {
  const u = String(connector ?? '').toUpperCase() as ConnectorType;
  return CONNECTOR_SHORT[u] ?? (connector ? String(connector) : '');
}
