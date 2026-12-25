/**
 * Centralized State Store — Single source of truth
 * UI reads from here via subscribe(). Only the controller writes via update().
 */

const state = {
  // --- User Inputs ---
  printTechnology: 'fabric', // 'fabric' | 'uv_dtf' | 'sublimation' | 'dropship' | 'digital' | 'ep'
  uvPrintType: 'normal', // 'normal' | '3d' | 'double' (double = A3 only)
  designTab: 'image', // 'image' | 'manual-size'
  inputMode: 'manual', // 'manual' | 'image' | 'manual-size'
  images: [], // Array of uploaded image objects
  manualSizes: [{ id: 'default-ms-1', width: '', height: '', qty: 1 }], // Start with one empty row
  format: 'A4',
  rawLength: '',
  quantity: 1,
  conversions: [], // Array of { id, type, qty }
  cart: [], // Array of cart items for mixed orders
  dropship: { variant: 'Sipper', qty: 1, placements: {}, addons: [], weight: 0.5 }, // current Dropship selection (printTechnology === 'dropship')
  digital: { variant: 'Paper 300 GSM', material: 'Paper 300 GSM', sides: 'Single side', premium: 'None', lamination: 'None', dieCut: false, handCut: false, fileSetting: false, qty: 1, weight: 0.3 }, // current Digital Printing selection (printTechnology === 'digital')
  ep: { colour: 'Gold', qty: 1, weight: 0.1 }, // current EP (Metallic Ink Transfer) Stickers selection (printTechnology === 'ep')
  designCount: 0,
  gstMode: 'none', // 'none' | 'add' | 'inclusive' — optional 18% GST for any technology
  deliveryMethod: 'pickup',
  selectedPartner: null,
  courierFilter: 'all',

  // --- Validation ---
  isValid: true,
  validationError: null,

  // --- Resolved (from formatParser — carries BOTH widths) ---
  printableWidth: 11,
  pricingWidth: 11,
  length: 8,
  totalMeters: 0,
  totalSqInches: 0,
  isSheetFormat: true,

  // --- Pricing ---
  printCost: 0,
  rateApplied: 0,
  methodLabel: '',
  printBreakdown: '',
  conversionCost: 0,
  conversionBreakdown: '',

  // --- Delivery ---
  packagingCost: 0,
  shippingCost: 0,
  partnerName: '',
  countedWeight: 0,
  eta: '',
  shippingBreakdown: '',
  allPartnerResults: [],

  // --- Output ---
  finalTotal: 0,
  quoteText: '',
};

const listeners = [];

export function getState() {
  return { ...state };
}

export function update(partial) {
  Object.assign(state, partial);
  listeners.forEach(fn => fn(getState()));
}

export function subscribe(fn) {
  listeners.push(fn);
}
