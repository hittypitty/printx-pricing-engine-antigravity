/**
 * EP Stickers panel — colour + sheets for PrintX Metallic Ink Transfer Stickers.
 * Mounted in #ep-mount; feeds the same cart → Decision & Calculation → Client Quote flow.
 */

import { getState, subscribe } from '../state/store.js';
import { updateDropship, addToCart } from '../controller/appController.js';
import { EP_COLOURS, EP_SHEET_LABEL, EP_PRODUCTION_TIME, EP_EXAMPLES_URL, findEPColour, epRateText, calcEP } from '../modules/epEngine.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let mount = null;
let lastColour = null;

export function init(container) {
  if (!container) return;
  mount = container;
  render();
  mount.addEventListener('change', onChange);
  mount.addEventListener('input', onInput);
  mount.addEventListener('click', onClick);
  subscribe(state => {
    if (state.printTechnology !== 'ep') return;
    const ep = state.ep || {};
    if (ep.colour !== lastColour || !mount.querySelector('#ep-colour')) render();
    else refreshSummary();
    syncAuto(state);
  });
}

function render() {
  const ep = getState().ep || { colour: 'Gold', qty: 1, weight: 0.1 };
  lastColour = ep.colour;
  const c = findEPColour(ep.colour);
  mount.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="card-icon">
            <polygon points="12 2 15 9 22 9 16.5 13.5 18.5 21 12 16.5 5.5 21 7.5 13.5 2 9 9 9"></polygon>
          </svg>
          EP Stickers — Metallic Ink Transfer
        </h2>
      </div>
      <div class="card-body">
        <label class="field-label">COLOUR</label>
        <div class="chip-group" style="margin-bottom: var(--space-md);">
          ${EP_COLOURS.map(x => `<button type="button" class="btn btn-select ${x.key === c.key ? 'active' : ''}" data-ep="colour" data-value="${esc(x.key)}" id="ep-colour-${esc(x.key.replace(/\s+/g, '-'))}">${x.icon} ${esc(x.key)}</button>`).join('')}
        </div>
        <input type="hidden" id="ep-colour" value="${esc(c.key)}" />
        <div class="ds-sub" id="ep-rate-text" style="margin-bottom: var(--space-md);">${esc(epRateText(c))}</div>
        <div class="ds-row">
          <div style="flex: 1 1 40%; min-width: 140px;">
            <label class="field-label">SHEET SIZE</label>
            <input type="text" class="input-field" value="${esc(EP_SHEET_LABEL)}" disabled id="ep-sheet-size" />
          </div>
          <div style="flex: 1; min-width: 110px;">
            <label class="field-label">SHEETS</label>
            <input type="number" class="input-field" min="${c.minSheets || 1}" step="1" value="${esc(ep.qty)}" data-ep="qty" id="ep-qty" />
          </div>
          <div style="flex: 1; min-width: 110px;">
            <label class="field-label">PARCEL WT (KG)</label>
            <input type="number" class="input-field" min="0" step="0.05" value="${esc(ep.weight)}" data-ep="weight" id="ep-weight" />
          </div>
        </div>
        <div class="ds-summary" id="ep-summary"></div>
        <div class="ds-sub" style="margin-top: var(--space-md); line-height: 1.6;">
          ⏳ Production time: ${esc(EP_PRODUCTION_TIME)} · 🚚 Delivery charges extra · 💰 GST extra<br/>
          <a href="${esc(EP_EXAMPLES_URL)}" target="_blank" rel="noopener">See EP sticker examples ↗</a>
        </div>
        <button type="button" class="btn btn-primary" data-ep="add" id="ep-add" style="width: 100%; margin-top: var(--space-lg); font-weight: 600;">+ Add to Quote</button>
      </div>
    </div>`;
  refreshSummary();
  syncAuto(getState());
}

// When designs are entered, the sheet count comes from them (read-only box)
function syncAuto(state) {
  const input = mount.querySelector('#ep-qty');
  if (!input) return;
  const auto = state.printTechnology === 'ep' && state.autoSheets ? state.autoSheets : null;
  input.disabled = !!auto;
  if (auto) input.value = String(Math.max(auto, state.dropshipQty || auto));
  else if (document.activeElement !== input) input.value = String((state.ep && state.ep.qty) || 1);
}

function refreshSummary() {
  const box = mount.querySelector('#ep-summary');
  if (!box) return;
  const st = getState();
  const ep = st.ep || {};
  if (!st.isValid && st.validationError) {
    box.innerHTML = `<div class="ds-line" style="color:#dc2626;"><span>⚠ ${esc(st.validationError)}</span></div>`;
    return;
  }
  const r = calcEP(ep.colour, (st.printTechnology === 'ep' && st.autoSheets) || ep.qty);
  box.innerHTML = `
    ${r.lines.map(l => `<div class="ds-line"><span>${esc(l.label)}</span><span>₹${l.amount}</span></div>`).join('')}
    <div class="ds-line ds-total"><span>${esc(r.colour)} · ${r.sheets} sheet${r.sheets > 1 ? 's' : ''}</span><span>₹${r.subtotal}</span></div>
    ${r.raisedToMin ? `<div class="ds-sub" style="color: #b45309; margin-top: 4px;">Rose Gold is minimum ${findEPColour(r.colour).minSheets} sheets — charged for ${r.sheets}.</div>` : ''}`;
}

function onChange(e) {
  const t = e.target;
  if (t.dataset.ep === 'qty') {
    updateDropship({ qty: Math.max(1, Math.floor(Number(t.value) || 1)) });
    t.value = getState().ep.qty;   // show the charged sheets (e.g. Rose Gold minimum 4)
  }
  if (t.dataset.ep === 'weight') updateDropship({ weight: Math.max(0, Number(t.value) || 0) });
}

function onInput(e) {
  const t = e.target;
  if (t.dataset.ep === 'qty' && t.value !== '') updateDropship({ qty: Math.max(1, Math.floor(Number(t.value) || 1)) });
  if (t.dataset.ep === 'weight' && t.value !== '') updateDropship({ weight: Math.max(0, Number(t.value) || 0) });
}

function onClick(e) {
  const btn = e.target.closest('[data-ep]');
  if (!btn) return;
  if (btn.dataset.ep === 'colour') {
    const c = findEPColour(btn.dataset.value);
    const cur = getState().ep || {};
    // Rose Gold: start at its 4-sheet minimum
    const qty = c.minSheets ? Math.max(c.minSheets, Number(cur.qty) || 1) : (Number(cur.qty) || 1);
    updateDropship({ colour: c.key, qty });
  }
  if (btn.dataset.ep === 'add') addToCart();
}
