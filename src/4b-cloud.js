
/* ---------- 4b. Cloud backend (Supabase) ----------
   When SUPA_CFG is filled and the Supabase library loaded, the site runs on the shared database
   (see supabase/*.sql). Until then, or with ?demo=1, it runs in demo mode on this device only. */
const SUPA_CFG = { url: '', key: '' };
const WANT_DEMO = /[?&]demo=1/.test(location.search);
const CLOUD = !WANT_DEMO && !!SUPA_CFG.url && typeof window.supabase !== 'undefined' && !!window.supabase.createClient;
const DEMO_MODE = !CLOUD;
const sb = CLOUD ? window.supabase.createClient(SUPA_CFG.url, SUPA_CFG.key, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
async function cloudRpc(fn, args) { const { data, error } = await sb.rpc(fn, args || {}); if (error) throw new AppError(error.code || 'RPC', error.message); return data; }
async function cloudInit() { /* filled in when the Supabase project is connected */ }
