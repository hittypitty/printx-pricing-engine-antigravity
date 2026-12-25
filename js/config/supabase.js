/**
 * Supabase connection for BV Catalog / Inventory.
 *
 * Fill these from Supabase dashboard → Project Settings → API
 * (same project as PrintX ERP).
 *
 *   SUPABASE_URL      → "Project URL"           e.g. https://abcdxyz.supabase.co
 *   SUPABASE_ANON_KEY → "anon public" key       (safe for the browser — data is protected by RLS)
 *
 * NEVER put the "service_role" key here.
 *
 * While these are empty, the catalog runs in local mode (sample data,
 * edits saved only in this browser).
 */

// When this calculator is hosted inside the PrintX ERP (same site), the ERP saves its own public
// Supabase URL + anon key in this browser, and they are used here automatically.
// Fill the two values below only if the calculator is hosted on its own.
let shared = {};
try { shared = JSON.parse(localStorage.getItem('bv_erp_supabase') || '{}') || {}; } catch (e) { shared = {}; }

export const SUPABASE_URL = '' || shared.url || '';
export const SUPABASE_ANON_KEY = '' || shared.key || '';
