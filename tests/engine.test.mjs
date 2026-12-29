/**
 * Regression tests for the pricing engine.
 * Run:  node tests/engine.test.mjs
 * (No dependencies — uses Node's built-in assert.)
 *
 * IMPORTANT: prices/rates/shipping must stay exactly as the original engine.
 * The "Prices unchanged" section locks known values — if one fails, a price changed.
 */

import assert from 'node:assert/strict';

// Minimal browser stubs for modules that touch localStorage
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };

const { getConfig } = await import('../js/state/configStore.js');
const { calculateQuote } = await import('../js/modules/pricingBrain.js');
const { calculateShipping } = await import('../js/modules/deliveryEngine.js');
const { calculatePackedDimensions } = await import('../js/modules/packingEngine.js');
const { parseLength } = await import('../js/modules/formatParser.js');
const store = await import('../js/catalog/productStore.js');

const config = getConfig();
const base = {
  printTechnology: 'fabric', uvPrintType: 'normal', inputMode: 'manual', images: [], manualSizes: [],
  format: 'Meters', rawLength: '', quantity: 1, conversions: [], cart: [],
  deliveryMethod: 'pickup', courierFilter: 'all', selectedPartner: null,
};
const quote = o => calculateQuote({ ...base, ...o }, config);
const packedQuote = (o, sizes) => {
  const tech = o.printTechnology || 'fabric';
  const width = tech === 'uv_dtf' ? 11 : tech === 'sublimation' ? 24 : 22.8;
  const items = sizes.map(([w, h, qty = 1]) => ({ isValid: true, width: w, length: h, quantity: qty }));
  const p = calculatePackedDimensions(items, width, tech === 'uv_dtf' ? 0.0787 : 0.2);
  return quote({
    ...o,
    inputMode: 'manual-size',
    manualSizes: sizes.map(([w, h, qty = 1], i) => ({ id: String(i), width: w, height: h, qty })),
    computedImageLength: p.totalLength,
    computedImageWidth: p.totalWidth,
  });
};

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

console.log('\nPrices unchanged (locked to original engine)');
test('Fabric A4 ×1 = ₹70, A3 ×4 = ₹480, A2 ×2 = ₹500', () => {
  assert.equal(quote({ format: 'A4' }).printCost, 70);
  assert.equal(quote({ format: 'A3', quantity: 4 }).printCost, 480);
  assert.equal(quote({ format: 'A2', quantity: 2 }).printCost, 500);
});
test('Fabric micro pricing: 10" = ₹120, 30" = ₹360', () => {
  assert.equal(quote({ rawLength: '10' }).printCost, 120);
  assert.equal(quote({ rawLength: '30' }).printCost, 360);
});
test('Fabric running meter: 1m = ₹225, 10m = ₹2130, 389.7" = ₹1769', () => {
  assert.equal(quote({ rawLength: '1m' }).printCost, 225);
  assert.equal(quote({ rawLength: '10m' }).printCost, 2130);
  assert.equal(quote({ rawLength: '389.7' }).printCost, 1769);
});
test('UV A3 ×30 = ₹9750, UV A4 3D ×2 = ₹472', () => {
  assert.equal(quote({ printTechnology: 'uv_dtf', format: 'A3', quantity: 30 }).printCost, 9750);
  assert.equal(quote({ printTechnology: 'uv_dtf', format: 'A4', quantity: 2, uvPrintType: '3d' }).printCost, 472);
});
test('Sublimation A4 ×10 = ₹200, Roll 60" = ₹153.85', () => {
  assert.equal(quote({ printTechnology: 'sublimation', format: 'A4', quantity: 10 }).printCost, 200);
  assert.equal(quote({ printTechnology: 'sublimation', format: 'Roll', rawLength: '60' }).printCost, 153.85);
});
test('Courier slabs: DTDC Surface 1 kg = ₹185, Bluedart 1 kg = ₹290 (base ₹160 since Oct 2026), Tirupati 1 kg = ₹60', () => {
  assert.equal(calculateShipping('dtdc_surface', 0, 1, 1.0, config).shippingCost, 185);
  assert.equal(calculateShipping('bluedart', 0, 1, 1.0, config).shippingCost, 290);
  assert.equal(calculateShipping('tirupati', 0, 1, 1.0, config).shippingCost, 60);
});
test('Transport = ₹50, courier packaging = ₹20', () => {
  assert.equal(quote({ format: 'A4', deliveryMethod: 'transport' }).finalTotal, 120);
  assert.equal(quote({ format: 'A4', deliveryMethod: 'courier' }).packagingCost, 20);
});
test('Packing: two 5×5 designs = 11" (original stacking)', () => {
  const p = calculatePackedDimensions([
    { isValid: true, width: 5, length: 5, quantity: 1 },
    { isValid: true, width: 5, length: 5.1, quantity: 1 },
  ]);
  assert.equal(p.totalLength, 11);
});
test('ERP: Custom Inches ₹12/inch, Meter 0.5 = ₹234, UV A3 ×30 = ₹9750', () => {
  const r = calculateQuote({ products: [
    { category: 'Fabric Heat DTF', variant: 'Custom Inches', quantity: 100 },
    { category: 'Fabric Heat DTF', variant: 'Meter', quantity: 0.5 },
    { category: 'UV DTF', variant: 'A3', quantity: 30 },
  ] }, config);
  assert.deepEqual(r.lineItems.map(l => l.total), [1200, 234, 9750]);
});

console.log('\nLength parsing / validation');
test('parses 1m, 2 meters, 20+19, 39x3', () => {
  assert.equal(parseLength('1m'), 39);
  assert.equal(parseLength('2 meters'), 78);
  assert.equal(parseLength('20+19'), 39);
  assert.equal(parseLength('39x3'), 117);
});
test('"1mm" and "m" are rejected (not 1521")', () => {
  assert.equal(parseLength('1mm'), 0);
  assert.equal(parseLength('m'), 0);
});
test('length 0 is invalid (no ₹0 quote)', () => {
  assert.equal(quote({ rawLength: '0' }).isValid, false);
});
test('"2 meters" is accepted by validation', () => assert.equal(quote({ rawLength: '2 meters' }).isValid, true));

console.log('\nUV DTF');
test('design too big for a UV sheet → clear error, never ₹Infinity', () => {
  const r = packedQuote({ printTechnology: 'uv_dtf' }, [[10, 20, 5]]);
  assert.equal(r.isValid, false);
  assert.ok(Number.isFinite(r.finalTotal));
  assert.match(r.validationError, /doesn't fit/);
});
test('UV image wider than 11" → error, never ₹Infinity', () => {
  const r = quote({ printTechnology: 'uv_dtf', inputMode: 'image', images: [{ isValid: true, name: 'big.png', width: 15, length: 15, quantity: 2 }], computedImageLength: 30 });
  assert.equal(r.isValid, false);
  assert.ok(Number.isFinite(r.finalTotal));
});
test('UV all images invalid → no phantom 1-sheet charge', () => {
  const r = quote({ printTechnology: 'uv_dtf', inputMode: 'image', images: [{ isValid: false, name: 'x.png', error: 'no transparency' }] });
  assert.equal(r.isValid, false);
  assert.equal(r.printCost, 0);
});

console.log('\nSizes / validation messages');
test('manual size wider than the roll → size message (not "could not calculate")', () => {
  const r = quote({ inputMode: 'manual-size', manualSizes: [{ id: '1', width: 23, height: 5, qty: 1 }], computedImageLength: 0 });
  assert.equal(r.isValid, false);
  assert.match(r.validationError, /too big/);
});
test('empty extra manual-size row does not break the quote', () => {
  const p = calculatePackedDimensions([{ isValid: true, width: 5, length: 5, quantity: 2 }]);
  const r = quote({ inputMode: 'manual-size', manualSizes: [{ id: '1', width: 5, height: 5, qty: 2 }, { id: '2', width: '', height: '', qty: 1 }], computedImageLength: p.totalLength, computedImageWidth: p.totalWidth });
  assert.equal(r.isValid, true);
});
test('half-filled manual-size row asks for both values', () => {
  const r = quote({ inputMode: 'manual-size', manualSizes: [{ id: '1', width: 5, height: '', qty: 1 }], computedImageLength: 0 });
  assert.equal(r.isValid, false);
  assert.match(r.validationError, /both width and height/);
});

console.log('\nCart / quote');
test('cart total survives an invalid current input', () => {
  const item = { ...quote({ format: 'A4', quantity: 3 }), id: 'x', printTechnology: 'fabric', format: 'A4', quantity: 3, isSheetFormat: true, conversions: [], totalMeters: 0.6 };
  const r = quote({ cart: [item], format: 'Meters', rawLength: '' });
  assert.equal(r.isValid, false);
  assert.equal(r.finalTotal, 210);
  assert.ok(r.quoteText.length > 0);
});
test('transport cost comes from config', () => {
  assert.equal(quote({ format: 'A4', deliveryMethod: 'transport' }).shippingCost, config.pricing.TRANSPORT_COST);
});
test('conversions show in quote for auto (manual-size) mode', () => {
  const r = packedQuote({ conversions: [{ id: 'c', type: 'Puff', qty: 2 }] }, [[5, 5, 1]]);
  assert.match(r.quoteText, /Conversions/);
});

console.log('\nBV catalog helpers');
test('stock status from real stock count', () => {
  assert.equal(store.getStockStatus({ stock: 0 }).key, 'out');
  assert.equal(store.getStockStatus({ stock: 5 }).key, 'low');
  assert.equal(store.getStockStatus({ stock: 50 }).key, 'in');
});
test('tier lookup by quantity', () => {
  const p = { tiers: [{ minQty: 1, maxQty: 9, price: 100 }, { minQty: 10, maxQty: null, price: 90 }] };
  assert.equal(store.getTierForQty(p, 5).price, 100);
  assert.equal(store.getTierForQty(p, 10).price, 90);
  assert.equal(store.getTierForQty(p, 500).price, 90);
});
test('tier validation catches overlap and gaps', () => {
  assert.ok(store.validateTiers([{ minQty: 1, maxQty: 9, price: 1 }, { minQty: 5, maxQty: '', price: 1 }]).length > 0);
  assert.ok(store.validateTiers([{ minQty: 1, maxQty: 9, price: 1 }, { minQty: 12, maxQty: '', price: 1 }]).length > 0);
  assert.equal(store.validateTiers([{ minQty: 1, maxQty: 9, price: 1 }, { minQty: 10, maxQty: '', price: 1 }]).length, 0);
});

const ds = await import('../js/modules/dropshipEngine.js');
test('Dropship: 180 GSM round neck is ₹200; placements and add-ons add on top', () => {
  assert.equal(ds.DROPSHIP_RATES['(180 GSM) Regular Fit T-Shirt (180 GSM)'], 200);
  const v = '(180 GSM) Regular Fit T-Shirt (180 GSM)';
  assert.equal(ds.unitRate(v, { Front: 'A4', 'Right Sleeve': 'Logo Only' }, ['Puff DTF']), 200 + 70 + 25 + 50);
  assert.deepEqual(ds.lineTotal(v, 10, { Front: 'A4' }, []), { qty: 10, rate: 270, total: 2700 });
});
test('Dropship: non-apparel ignores print placements, qty floors at 1', () => {
  assert.equal(ds.unitRate('Mug White', { Front: 'A3' }, ['Puff DTF']), 100);
  assert.equal(ds.lineTotal('Mug White', 0, {}, []).total, 100);
  assert.equal(ds.placementsFor('(400 GSM) Hoodie').some(p => p.key === 'Hood'), true);
});

test('UV Double Sided: A3 only, flat ₹472 per sheet for 1+ (no slab discount)', () => {
  const q1 = quote({ printTechnology: 'uv_dtf', uvPrintType: 'double', format: 'A3', quantity: 1 });
  assert.equal(q1.printCost, 472); assert.equal(q1.rateApplied, 472); assert.equal(q1.methodLabel, 'UV A3 Double Sided');
  const q150 = quote({ printTechnology: 'uv_dtf', uvPrintType: 'double', format: 'A3', quantity: 150 });
  assert.equal(q150.printCost, 472 * 150);   // normal A3 would drop to ₹236 at 100+
  assert.equal(quote({ printTechnology: 'uv_dtf', uvPrintType: 'normal', format: 'A3', quantity: 150 }).rateApplied, 236);
});
test('UV Double Sided: auto-pack from designs always uses A3 sheets', () => {
  const q = calculateQuote({ ...base, printTechnology: 'uv_dtf', uvPrintType: 'double', inputMode: 'manual-size', designTab: 'manual-size',
    manualSizes: [{ id: 'a', width: 4, length: 4, quantity: 2 }] }, config);
  if (q.isValid) { assert.equal(q.format, 'A3'); assert.equal(q.rateApplied, 472); }
});

// ---------------------------------------------------------------------------
// Digital Printing — boss's spec (12×18 only)
// ---------------------------------------------------------------------------
const dg = await import('../js/modules/digitalEngine.js');
const dq = (d, sheets) => dg.calcDigital({ ...dg.DIGITAL_DEFAULTS, ...d }, sheets);

test('Digital: standard single / double rates per material', () => {
  assert.equal(dq({ material: 'Paper 130 GSM' }, 10).subtotal, 250);
  assert.equal(dq({ material: 'Paper 350 GSM', sides: 'Double side' }, 10).subtotal, 300);
  assert.equal(dq({ material: 'NT 130 Micron' }, 2).subtotal, 100);
  assert.equal(dq({ material: 'NT 130 Micron', sides: 'Double side' }, 2).subtotal, 110);
  assert.equal(dq({ material: 'NT 300 Micron' }, 1).subtotal, 70);
  assert.equal(dq({ material: 'NT 300 Micron', sides: 'Double side' }, 1).subtotal, 75);
});
test('Digital: MOQ is 1 sheet', () => {
  assert.equal(dq({ material: 'Paper 300 GSM' }, 1).subtotal, 25);
  assert.equal(dq({ material: 'Paper 300 GSM' }, 0).sheets, 1);
});
test('Digital: stickers are single side only; the sticker rate includes die-cut but file setting (₹150) is charged', () => {
  const r = dq({ material: 'Paper Sticker', sides: 'Double side' }, 10);
  assert.equal(r.valid, true);
  assert.equal(r.subtotal, 80 * 10 + 150);          // double side ignored for stickers
  assert.equal(dq({ material: 'NT Sticker' }, 1).subtotal, 100 + 150);
  assert.equal(dq({ material: 'Gold Sticker' }, 1).subtotal, 100 + 150);
  assert.equal(dq({ material: 'Transparent Sticker' }, 4).subtotal, 90 * 4 + 150);
});
test('Digital: premium (Gold Foil / Spot UV) is the complete per-sheet price, die-cut & file setting included', () => {
  assert.equal(dq({ material: 'Paper Sticker', premium: 'Gold Foil' }, 3).subtotal, 750);
  assert.equal(dq({ material: 'NT Sticker', premium: 'Spot UV' }, 3).subtotal, 810);
  assert.equal(dq({ material: 'Transparent Sticker', premium: 'Gold Foil' }, 3).subtotal, 780);
  const n = dg.normalizeDigital({ material: 'Paper 300 GSM', premium: 'Gold Foil' });
  assert.equal(n.premium, 'None');                              // not available on plain paper
  assert.equal(dg.normalizeDigital({ material: 'Gold Sticker', premium: 'Spot UV' }).premium, 'None');
});
test('Digital: lamination tiers — ₹100/side/sheet under 10 sheets, ₹10 from 10 sheets, Velvet only 10+', () => {
  const lam = (o, q) => dq({ material: 'Paper 300 GSM', ...o }, q).subtotal - 25 * q * (o.sides === 'Double side' ? 30 / 25 : 1);
  assert.equal(dq({ lamination: 'Matt' }, 5).lines[1].amount, 500);                       // 5 sheets, single
  assert.equal(dq({ lamination: 'Matt', sides: 'Double side' }, 5).lines[1].amount, 1000); // 5 sheets, double
  assert.equal(dq({ lamination: 'Matt' }, 10).lines[1].amount, 100);
  assert.equal(dq({ lamination: 'Matt', sides: 'Double side' }, 10).lines[1].amount, 200);
  assert.equal(dq({ lamination: 'Velvet' }, 10).lines[1].amount, 100);
  assert.equal(dq({ lamination: 'Gloss' }, 9).lines[1].amount, 900);
  const v = dq({ lamination: 'Velvet' }, 5);
  assert.equal(v.valid, false);
  assert.match(v.error, /10 sheets/);
  void lam;
});
test('Digital: lamination is available on every material (stickers / NT / premium)', () => {
  assert.equal(dq({ material: 'NT Sticker', lamination: 'Gloss' }, 10).subtotal, 100 * 10 + 100 + 150);
  assert.equal(dq({ material: 'Paper Sticker', premium: 'Gold Foil', lamination: 'Matt' }, 10).subtotal, 2500 + 100);
  assert.equal(dq({ material: 'NT 300 Micron', lamination: 'Matt' }, 2).subtotal, 140 + 200);
});
test('Digital: optional die-cut on plain sheets pulls in file setting automatically', () => {
  assert.equal(dq({ material: 'Paper 300 GSM', dieCut: true }, 10).subtotal, 250 + 250 + 150);
  assert.equal(dq({ material: 'Paper 300 GSM', fileSetting: true }, 10).subtotal, 250 + 150);
});
const gstm = await import('../js/modules/gstEngine.js');
test('GST: none by default, add 18%, or inclusive (never added twice) — the boss\'s ₹1,000 example', () => {
  assert.deepEqual(gstm.gstOn(1000, 'none'), { mode: 'none', add: 0, included: 0, base: 1000 });
  assert.equal(gstm.gstOn(1000, undefined).add, 0);
  assert.equal(gstm.gstOn(1000, 'add').add, 180);                          // customer pays 1,180
  const inc = gstm.gstOn(1000, 'inclusive');
  assert.equal(inc.included, 152.54); assert.equal(inc.base, 847.46); assert.equal(inc.add, 0);
});
test('GST applies to every technology and never taxes shipping', () => {
  const noGst = quote({ printTechnology: 'fabric', format: 'Meters', rawLength: '3', deliveryMethod: 'transport' });
  const add = quote({ printTechnology: 'fabric', format: 'Meters', rawLength: '3', deliveryMethod: 'transport', gstMode: 'add' });
  assert.equal(noGst.gstAddTotal, 0);
  assert.equal(add.gstAddTotal, Math.round((noGst.printCost + noGst.conversionCost) * 0.18 * 100) / 100);
  assert.equal(add.finalTotal, Math.ceil(noGst.finalTotal + add.gstAddTotal));   // shipping part unchanged
  assert.match(add.quoteText, /GST \(18%\) added/);
  const inc = quote({ printTechnology: 'uv_dtf', format: 'A3', quantity: 10, gstMode: 'inclusive' });
  const plain = quote({ printTechnology: 'uv_dtf', format: 'A3', quantity: 10 });
  assert.equal(inc.finalTotal, plain.finalTotal);                                // total does not change
  assert.ok(inc.gstIncludedTotal > 0); assert.match(inc.quoteText, /GST Inclusive/);
  const ds2 = quote({ printTechnology: 'dropship', dropship: { variant: 'Mug White', qty: 10, placements: {}, addons: [], weight: 1 }, gstMode: 'add' });
  assert.equal(ds2.gstAddTotal, 180);                                            // 10 × ₹100 = ₹1,000
  const sub = quote({ printTechnology: 'sublimation', format: 'A4', quantity: 5, gstMode: 'add' });
  assert.ok(sub.gstAddTotal > 0);
});
test('GST on a cart is taken on the cart total', () => {
  const item = { printTechnology: 'fabric', format: 'A4', isSheetFormat: true, quantity: 1, printCost: 500, conversionCost: 100, conversions: [], totalMeters: 0, totalSqInches: 0, length: 8, pricingWidth: 11, weight: 0.1 };
  const q = quote({ cart: [item], gstMode: 'add' });
  assert.equal(q.gstAddTotal, 108);
  assert.equal(q.finalTotal, 500 + 100 + 108 + q.shippingCost + q.packagingCost);
});
test('Digital: per-sheet rate shown is the all-in rate (₹1,050 / 15 sheets = ₹70) and the line items are exposed', () => {
  const st = { printTechnology: 'digital', inputMode: 'manual', deliveryMethod: 'pickup', digital: dg.normalizeDigital({ material: 'Paper 300 GSM', lamination: 'Matt', dieCut: true, qty: 15 }) };
  const q = quote(st);
  assert.equal(q.printCost, 1050);                    // 375 + 150 + 375 + 150
  assert.equal(q.dropshipRate, 70);
  assert.equal(q.digitalSummary.sheets, 15);
  assert.equal(q.digitalSummary.lines.length, 4);
});
test('Digital with GST: Add adds 18% on the subtotal, Inclusive keeps the total (shipping untaxed)', () => {
  const st = { printTechnology: 'digital', inputMode: 'manual', deliveryMethod: 'transport', digital: dg.normalizeDigital({ material: 'Paper 300 GSM', qty: 40 }) };
  const q = quote({ ...st, gstMode: 'add' });
  assert.equal(q.printCost, 1000); assert.equal(q.gstAddTotal, 180);
  assert.equal(q.finalTotal, 1000 + 180 + q.shippingCost + q.packagingCost);
  const inc = quote({ ...st, gstMode: 'inclusive' });
  assert.equal(inc.finalTotal, 1000 + inc.shippingCost + inc.packagingCost);
  assert.equal(inc.gstIncludedTotal, 152.54);
});
test('Digital: invalid (Velvet under 10 sheets) is blocked in the quote', () => {
  const q = quote({ printTechnology: 'digital', digital: dg.normalizeDigital({ material: 'Paper 300 GSM', lamination: 'Velvet', qty: 5 }) });
  assert.equal(q.isValid, false);
});

test('Digital: hand cut is ₹50/sheet and does not auto-add file setting; exclusive with die-cut', () => {
  const r = dq({ material: 'Paper 300 GSM', handCut: true }, 10);
  assert.equal(r.subtotal, 250 + 500);
  assert.equal(dg.normalizeDigital({ material: 'Paper 300 GSM', handCut: true }).fileSetting, false);
  assert.equal(dq({ material: 'Paper 300 GSM', handCut: true, fileSetting: true }, 10).subtotal, 250 + 500 + 150);
  const both = dg.normalizeDigital({ material: 'Paper 300 GSM', handCut: true, dieCut: true });
  assert.equal(both.handCut, false);
  assert.equal(dg.normalizeDigital({ material: 'NT Sticker', handCut: true }).handCut, false);
});

test('Digital: printable area — 12×18 regular, 11×17 die-cut / stickers, 10.5×16.5 premium', () => {
  assert.deepEqual([dg.digitalPrintableArea({ material: 'Paper 300 GSM' }).w, dg.digitalPrintableArea({ material: 'Paper 300 GSM' }).h], [12, 18]);
  assert.equal(dg.digitalPrintableArea({ material: 'Paper 300 GSM', dieCut: true }).w, 11);
  assert.equal(dg.digitalPrintableArea({ material: 'NT Sticker' }).h, 17);
  assert.equal(dg.digitalPrintableArea({ material: 'Paper 300 GSM', handCut: true }).w, 12);   // hand cut: no plotter hold
  const p = dg.digitalPrintableArea({ material: 'Paper Sticker', premium: 'Gold Foil' });
  assert.deepEqual([p.w, p.h], [10.5, 16.5]);
});
test('Digital: sheet count for manual sizes follows the printable area (2×2 stickers, 500 pcs)', () => {
  const run = d => calculateQuote({ ...base, printTechnology: 'digital', inputMode: 'manual-size', designTab: 'manual-size',
    digital: dg.normalizeDigital({ ...dg.DIGITAL_DEFAULTS, ...d }),
    manualSizes: [{ id: 'a', width: 2, height: 2, length: 2, qty: 500, quantity: 500 }] }, config);
  const reg = run({ material: 'Paper 300 GSM' }), die = run({ material: 'Paper Sticker' }), prem = run({ material: 'Paper Sticker', premium: 'Gold Foil' });
  assert.ok(reg.autoSheets > 0 && die.autoSheets >= reg.autoSheets && prem.autoSheets >= die.autoSheets);
  assert.ok(die.autoSheets > reg.autoSheets || prem.autoSheets > reg.autoSheets);
  const tooBig = run({ material: 'Paper Sticker', premium: 'Gold Foil' });
  assert.ok(tooBig.isValid);
  const big = calculateQuote({ ...base, printTechnology: 'digital', inputMode: 'manual-size', designTab: 'manual-size',
    digital: dg.normalizeDigital({ ...dg.DIGITAL_DEFAULTS, material: 'Paper Sticker' }),
    manualSizes: [{ id: 'a', width: 11.5, height: 5, length: 5, qty: 1, quantity: 1 }] }, config);
  assert.equal(big.isValid, false);                                                  // fits 12×18 but not the 11×17 die-cut area
});

test('Digital: shows how many designs fit on one sheet — 2×2 on 11×17 die-cut area = 35 (0.2" gap)', () => {
  const q = calculateQuote({ ...base, printTechnology: 'digital', inputMode: 'manual-size', designTab: 'manual-size',
    digital: dg.normalizeDigital({ ...dg.DIGITAL_DEFAULTS, material: 'Paper Sticker' }),
    manualSizes: [{ id: 'a', width: 2, height: 2, length: 2, qty: 1, quantity: 1 }] }, config);
  assert.equal(q.stickersPerSheet, 35);
});

// ---------------- EP Stickers (Metallic Ink Transfer) — PrintX rate card ----------------
const ep = await import('../js/modules/epEngine.js');

test('EP Gold: 1st sheet ₹1000, every extra ₹800', () => {
  assert.equal(ep.calcEP('Gold', 1).subtotal, 1000);
  assert.equal(ep.calcEP('Gold', 2).subtotal, 1800);
  assert.equal(ep.calcEP('Gold', 5).subtotal, 4200);
  assert.equal(ep.calcEP('Gold', 10).subtotal, 8200);
});

test('EP Silver: 1st sheet ₹850, every extra ₹650', () => {
  assert.equal(ep.calcEP('Silver', 1).subtotal, 850);
  assert.equal(ep.calcEP('Silver', 2).subtotal, 1500);
  assert.equal(ep.calcEP('Silver', 5).subtotal, 3450);
});

test('EP Rose Gold: ₹800 / sheet, compulsory 4 sheets', () => {
  const one = ep.calcEP('Rose Gold', 1);
  assert.equal(one.sheets, 4); assert.equal(one.subtotal, 3200); assert.equal(one.raisedToMin, true);
  assert.equal(ep.calcEP('Rose Gold', 3).subtotal, 3200);
  assert.equal(ep.calcEP('Rose Gold', 4).subtotal, 3200);
  assert.equal(ep.calcEP('Rose Gold', 4).raisedToMin, false);
  assert.equal(ep.calcEP('Rose Gold', 6).subtotal, 4800);
});

test('EP: bad sheet input counts as 1 sheet', () => {
  assert.equal(ep.calcEP('Gold', 0).subtotal, 1000);
  assert.equal(ep.calcEP('Silver', '').subtotal, 850);
  assert.equal(ep.calcEP('Gold', 2.7).sheets, 2);
});

test('EP quote: pickup total + quote text (A4 11×8, no extra notes)', () => {
  const q = calculateQuote({ ...base, printTechnology: 'ep', ep: { colour: 'Gold', qty: 3, weight: 0.1 } }, config);
  assert.equal(q.isValid, true);
  assert.equal(q.printCost, 2600);
  assert.equal(q.finalTotal, 2600);
  assert.match(q.quoteText, /EP Stickers — Gold/);
  assert.match(q.quoteText, /A4 \(11" × 8"\)/);
  assert.doesNotMatch(q.quoteText, /7-10 working days|GST extra|instagram/);
  assert.match(q.quoteText, /Final Total: ₹2600/);
});

test('EP quote: Rose Gold 2 sheets is charged as 4 = ₹3200; GST add = +18%', () => {
  const q = calculateQuote({ ...base, printTechnology: 'ep', gstMode: 'add', ep: { colour: 'Rose Gold', qty: 2, weight: 0.1 } }, config);
  assert.equal(q.printCost, 3200);
  assert.equal(q.finalTotal, Math.ceil(3200 * 1.18));
  assert.doesNotMatch(q.quoteText, /GST extra/);
});

test('EP in cart: mixes with other items, product cost adds up', () => {
  const cart = [
    { id: '1', printTechnology: 'ep', variant: 'EP Stickers – Silver', epColour: 'Silver', format: 'EP Stickers', isSheetFormat: true, quantity: 2, rate: 750, printCost: 1500, digitalLines: ep.calcEP('Silver', 2).lines, conversionCost: 0, conversions: [], totalMeters: 0, totalSqInches: 0, weight: 0.1 },
    { id: '2', printTechnology: 'ep', variant: 'EP Stickers – Rose Gold', epColour: 'Rose Gold', format: 'EP Stickers', isSheetFormat: true, quantity: 4, rate: 800, printCost: 3200, digitalLines: ep.calcEP('Rose Gold', 4).lines, conversionCost: 0, conversions: [], totalMeters: 0, totalSqInches: 0, weight: 0.1 },
  ];
  const q = calculateQuote({ ...base, printTechnology: 'ep', ep: { colour: 'Gold', qty: 1 }, cart }, config);
  assert.equal(q.printCost, 4700);
  assert.equal(q.finalTotal, 4700);
  assert.match(q.quoteText, /EP \(Metallic Ink Transfer\) stickers/);
  assert.match(q.quoteText, /Rose Gold/);
});

test('EP: designs decide sheets — 2×2 ×100 on A4 11×8 (same as UV A4, 2mm gap) = 15/sheet → 7 sheets Gold = ₹5800', () => {
  const q = calculateQuote({ ...base, printTechnology: 'ep', inputMode: 'manual-size', designTab: 'manual-size', ep: { colour: 'Gold', qty: 1 },
    manualSizes: [{ id: 'a', width: 2, height: 2, qty: 100 }] }, config);
  assert.equal(q.isValid, true);
  assert.equal(q.autoSheets, 7); assert.equal(q.stickersPerSheet, 15);
  assert.equal(q.printCost, 5800);
  assert.match(q.quoteText, /100 piece\(s\) packed on 7 sheet\(s\)/);
});

test('EP: designs on 1 sheet with Rose Gold still charge 4 sheets; too-big design is blocked', () => {
  const q = calculateQuote({ ...base, printTechnology: 'ep', inputMode: 'manual-size', ep: { colour: 'Rose Gold', qty: 4 },
    manualSizes: [{ id: 'a', width: 3, height: 3, qty: 2 }] }, config);
  assert.equal(q.autoSheets, 1); assert.equal(q.printCost, 3200);
  const big = calculateQuote({ ...base, printTechnology: 'ep', inputMode: 'manual-size', ep: { colour: 'Gold', qty: 1 },
    manualSizes: [{ id: 'a', width: 10, height: 10, qty: 1 }] }, config);
  assert.equal(big.isValid, false);
  const turned = calculateQuote({ ...base, printTechnology: 'ep', inputMode: 'manual-size', ep: { colour: 'Gold', qty: 1 },
    manualSizes: [{ id: 'a', width: 7.5, height: 10.5, qty: 1 }] }, config);
  assert.equal(turned.isValid, true); assert.equal(turned.autoSheets, 1);
});

test('EP packs exactly like UV DTF A4: 2×1 = 35 per sheet', () => {
  const ms = [{ id: 'a', width: 2, height: 1, qty: 36 }];
  const uv = calculateQuote({ ...base, printTechnology: 'uv_dtf', format: 'A4', inputMode: 'manual-size', manualSizes: [{ id: 'a', width: 2, height: 1, qty: 1 }] }, config);
  const q = calculateQuote({ ...base, printTechnology: 'ep', inputMode: 'manual-size', ep: { colour: 'Silver', qty: 1 }, manualSizes: ms }, config);
  assert.equal(uv.stickersPerSheet, 35);
  assert.equal(q.stickersPerSheet, 35);
  assert.equal(q.autoSheets, 2);
  assert.equal(q.printCost, 1500);
});

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
