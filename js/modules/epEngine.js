/**
 * EP Stickers — PrintX Metallic Ink Transfer Stickers (pure calculation, no DOM, unit-tested).
 *
 * Sheet: A4 (11" × 8")
 *   Gold      — 1st sheet ₹1000, every extra sheet ₹800
 *   Silver    — 1st sheet ₹850,  every extra sheet ₹650
 *   Rose Gold — ₹800 per sheet, minimum 4 sheets (compulsory)
 * Production time 7-10 working days · delivery charges extra · GST extra.
 */

export const EP_SHEET_LABEL = 'A4 (11" × 8")';
export const EP_SHEET = { w: 11, h: 8 };   // designs are packed exactly like UV DTF A4 (2mm gap, turned if that fits better)
export const EP_PRODUCTION_TIME = '7-10 working days';
export const EP_EXAMPLES_URL = 'https://www.instagram.com/stories/highlights/18004046855852354/';

export const EP_COLOURS = [
  { key: 'Gold', icon: '💛', first: 1000, extra: 800 },
  { key: 'Silver', icon: '⚪', first: 850, extra: 650 },
  { key: 'Rose Gold', icon: '🌹', perSheet: 800, minSheets: 4 },
];

export const findEPColour = key => EP_COLOURS.find(c => c.key === key) || EP_COLOURS[0];

/** Short rate text for a colour, e.g. "1st sheet ₹1000 · extra ₹800" */
export function epRateText(c) {
  return c.perSheet
    ? `₹${c.perSheet} / sheet · min ${c.minSheets} sheets`
    : `1st sheet ₹${c.first} · extra sheet ₹${c.extra}`;
}

/**
 * Price for `sheetsIn` sheets of colour `colourKey`.
 * Rose Gold below 4 sheets is charged as 4 (raisedToMin = true).
 */
export function calcEP(colourKey, sheetsIn) {
  const c = findEPColour(colourKey);
  let sheets = Math.max(1, Math.floor(Number(sheetsIn) || 1));
  let raisedToMin = false;
  if (c.minSheets && sheets < c.minSheets) { sheets = c.minSheets; raisedToMin = true; }

  const lines = [];
  let subtotal;
  if (c.perSheet) {
    subtotal = sheets * c.perSheet;
    lines.push({ label: `${sheets} sheets × ₹${c.perSheet}${raisedToMin ? ` (minimum ${c.minSheets} sheets)` : ''}`, amount: subtotal });
  } else {
    subtotal = c.first + (sheets - 1) * c.extra;
    lines.push({ label: '1st sheet', amount: c.first });
    if (sheets > 1) lines.push({ label: `${sheets - 1} extra sheet${sheets > 2 ? 's' : ''} × ₹${c.extra}`, amount: (sheets - 1) * c.extra });
  }

  return {
    valid: true,
    colour: c.key,
    sheets,
    raisedToMin,
    subtotal,
    rate: Math.round((subtotal / sheets) * 100) / 100,
    lines,
    variant: `EP Stickers – ${c.key}`,
    options: `Metallic Ink Transfer · ${c.key} · ${EP_SHEET_LABEL}`,
  };
}
