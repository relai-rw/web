import { describe, expect, it } from 'vitest';
import {
  PUMP_PRODUCT_SETS,
  SELLABLE_PRODUCT_TYPES,
  pointLabel,
  productChoices,
  productCode,
  productList,
  productLabel,
  productName,
  productSetFromKey,
  productShortLabel,
  productSetKey,
  productSetName,
  pumpProductSetChoices,
  pumpProducts,
} from './product-types';

describe('productList', () => {
  it('lists what a company sells as a sentence, in the usual order', () => {
    expect(productList(['EV_DC_FAST', 'DIESEL', 'GASOLINE'])).toBe('Gasoline, diesel, EV charging');
    expect(productList(['EV_DC_FAST', 'DIESEL', 'EV_AC', 'GASOLINE'])).toBe('Gasoline, diesel, EV AC, EV charging');
    expect(productList(['EV_AC', 'DIESEL'])).toBe('Diesel, EV AC');
    expect(productList(['EV_DC_ULTRA'])).toBe('EV DC ultra');
    expect(productList([])).toBe('');
  });
});

describe('what a pump sells', () => {
  it('reads product_types in the usual order, whatever order they arrive in', () => {
    expect(pumpProducts({ product_type: 'GASOLINE', product_types: ['DIESEL', 'GASOLINE'] })).toEqual(['GASOLINE', 'DIESEL']);
    expect(pumpProducts({ productType: 'EV_DC_FAST', productTypes: ['EV_DC_FAST'] })).toEqual(['EV_DC_FAST']);
  });

  it('falls back to product_type when a response has no product_types', () => {
    expect(pumpProducts({ product_type: 'DIESEL' })).toEqual(['DIESEL']);
    expect(pumpProducts({ product_type: 'EV_AC', product_types: [] })).toEqual(['EV_AC']);
    expect(pumpProducts({ productType: 'EV_DC_ULTRA' })).toEqual(['EV_DC_ULTRA']);
    expect(pumpProducts({ fuel_type: 'DIESEL' })).toEqual(['DIESEL']);
  });

  it('names a set in one label', () => {
    expect(productSetName(['DIESEL', 'GASOLINE'])).toBe('Gasoline and diesel');
    expect(productSetName(['GASOLINE'])).toBe('Gasoline');
    expect(productSetName(['EV_DC_FAST'])).toBe('EV charging');
    expect(productSetName(['EV_AC'])).toBe('EV · AC');
  });

  it('turns a set into one select value and back', () => {
    expect(productSetKey(['DIESEL', 'GASOLINE'])).toBe('GASOLINE+DIESEL');
    expect(productSetFromKey('GASOLINE+DIESEL')).toEqual(['GASOLINE', 'DIESEL']);
    expect(productSetFromKey('EV_DC_ULTRA')).toEqual(['EV_DC_ULTRA']);
  });
});

describe('what can be set up now', () => {
  it('sells one EV product, EV charging, besides the two fuels', () => {
    expect(SELLABLE_PRODUCT_TYPES).toEqual(['GASOLINE', 'DIESEL', 'EV_DC_FAST']);
    expect(productName('EV_DC_FAST')).toBe('EV charging');
    expect(productLabel('EV_DC_FAST')).toBe('EV charging');
    expect(productShortLabel('EV_DC_FAST')).toBe('EV');
    expect(productCode('EV_DC_FAST')).toBe('EV');
  });

  it('offers the four pump sets, dual fuel first, and no AC or DC ultra charging', () => {
    expect(PUMP_PRODUCT_SETS.map(productSetName)).toEqual(['Gasoline and diesel', 'Gasoline', 'Diesel', 'EV charging']);
    expect(SELLABLE_PRODUCT_TYPES).not.toContain('EV_AC');
    expect(SELLABLE_PRODUCT_TYPES).not.toContain('EV_DC_ULTRA');
  });

  it('offers fuel only for a new pump or a fuel pump, since a charger is added with Connect a charger', () => {
    const fuel = [{ types: ['GASOLINE', 'DIESEL'], sellable: true }, { types: ['GASOLINE'], sellable: true }, { types: ['DIESEL'], sellable: true }];
    expect(pumpProductSetChoices()).toEqual(fuel);
    expect(pumpProductSetChoices(['GASOLINE', 'DIESEL'])).toEqual(fuel);
    expect(pumpProductSetChoices(['DIESEL'])).toEqual(fuel);
  });

  it('offers EV charging for a charger set up by hand, keeping an old AC or DC ultra set, marked as no longer offered', () => {
    expect(pumpProductSetChoices(['EV_DC_FAST'])).toEqual([{ types: ['EV_DC_FAST'], sellable: true }]);
    expect(pumpProductSetChoices(['EV_AC'])).toEqual([
      { types: ['EV_DC_FAST'], sellable: true },
      { types: ['EV_AC'], sellable: false },
    ]);
    expect(pumpProductSetChoices(['EV_DC_ULTRA'])).toEqual([
      { types: ['EV_DC_FAST'], sellable: true },
      { types: ['EV_DC_ULTRA'], sellable: false },
    ]);
  });

  it('offers sold products in filters, plus an old one already chosen', () => {
    expect(productChoices()).toEqual(['GASOLINE', 'DIESEL', 'EV_DC_FAST']);
    expect(productChoices('DIESEL')).toEqual(['GASOLINE', 'DIESEL', 'EV_DC_FAST']);
    expect(productChoices('EV_AC')).toEqual(['GASOLINE', 'DIESEL', 'EV_AC', 'EV_DC_FAST']);
    expect(productChoices('EV_DC_ULTRA')).toEqual(['GASOLINE', 'DIESEL', 'EV_DC_FAST', 'EV_DC_ULTRA']);
  });

  it('still labels old AC and DC ultra sales, as retired where there is room', () => {
    expect(productName('EV_AC')).toBe('EV · AC');
    expect(productCode('EV_AC')).toBe('EV AC');
    expect(productName('EV_DC_ULTRA')).toBe('EV · DC ultra');
    expect(productLabel('EV_DC_ULTRA')).toBe('EV · DC ultra (retired)');
    expect(productShortLabel('EV_DC_ULTRA')).toBe('DC ultra');
  });

  it('tags products with the design codes, an old ultra charger spelled out', () => {
    expect(['GASOLINE', 'DIESEL', 'EV_DC_FAST', 'EV_DC_ULTRA'].map(productCode)).toEqual(['GAS', 'DSL', 'EV', 'EV ULTRA']);
  });
});

describe('naming a pump or charger', () => {
  it('names a pump, and a charger read by hand, by the station number', () => {
    expect(pointLabel(2, 'DIESEL')).toBe('Pump 2');
    expect(pointLabel(4, 'EV_DC_FAST')).toBe('Charger 4');
    expect(pointLabel(4, 'EV_DC_FAST', { charger_name: null, ocpp_connector_id: null })).toBe('Charger 4');
  });

  it("names a connector of an OCPP charger by its charger, from a pump row or a report line", () => {
    expect(pointLabel(9, 'EV_DC_FAST', { charger_name: 'Charger 8', ocpp_connector_id: 2 })).toBe('Charger 8 · connector 2');
    expect(pointLabel(9, 'EV_DC_FAST', { chargerName: 'Charger 8', connectorId: 2 })).toBe('Charger 8 · connector 2');
    // Without the connector number it cannot say which one: keep the number.
    expect(pointLabel(9, 'EV_DC_FAST', { charger_name: 'Charger 8' })).toBe('Charger 9');
  });
});
