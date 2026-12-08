/* =========================================================================
   My Sofra (سفرتي): multi-vendor home-chef food marketplace for Egypt.
   Same build as the Travel U site: one index.html built from src/ (build.sh).
     2. base: i18n, formatting, icons, brand, food artwork
     3. seed: demo data (Cairo + Giza kitchens, menus, accounts)
     4. store: data layer + order / payment / delivery / subscription services
     4b. cloud: Supabase backend (auth, tables with RLS, server functions)
     5. ui kit · 6 public site · 7 customer · 8 kitchen · 8b courier · 9 admin · 10 router
   ========================================================================= */
'use strict';

/* ---------- i18n ---------- */
const LANG_KEY = 'sofra_lang';
let LANG = (() => { try { return localStorage.getItem(LANG_KEY) || 'ar'; } catch (e) { return 'ar'; } })();
const tr = (ar, en) => (LANG === 'en' && en ? en : ar);
const L = (o) => (o == null ? '' : typeof o === 'string' ? o : (LANG === 'en' ? (o.en || o.ar) : (o.ar || o.en)) || '');
function applyLang() { document.documentElement.lang = LANG; document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr'; }
applyLang();

/* ---------- formatting ---------- */
const locale = () => (LANG === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const fmtN = (n) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Math.round((n || 0) * 100) / 100);
const money = (n) => (LANG === 'ar' ? fmtN(n) + ' ج.م' : 'EGP ' + fmtN(n));
const fmtD = (d, o) => d ? new Intl.DateTimeFormat(locale(), o || { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d)) : '—';
const fmtDT = (d) => fmtD(d, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtT = (d) => fmtD(d, { hour: '2-digit', minute: '2-digit' });
const iso = (d) => new Date(d).toISOString();
const dayKey = (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const ago = (d) => {
  const m = Math.round((Date.now() - new Date(d)) / 6e4);
  if (m < 1) return tr('الآن', 'just now');
  if (m < 60) return tr(`منذ ${m} دقيقة`, `${m} min ago`);
  const h = Math.round(m / 60); if (h < 24) return tr(`منذ ${h} ساعة`, `${h} h ago`);
  const dd = Math.round(h / 24); if (dd < 30) return tr(`منذ ${dd} يوم`, `${dd} d ago`);
  return fmtD(d);
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
const refCode = (p) => p + '-' + Date.now().toString(36).toUpperCase().slice(-4) + Math.random().toString(36).toUpperCase().slice(2, 5);
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
const sum = (arr, f) => arr.reduce((a, x) => a + (f ? f(x) : x), 0);
const avg = (arr) => (arr.length ? sum(arr) / arr.length : 0);
const r1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
const round2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
/** Egyptian mobile → 2010xxxxxxxx; returns '' when invalid */
function normPhone(p) {
  let d = String(p || '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(2);
  if (d.startsWith('01') && d.length === 11) d = '2' + d;
  if (d.startsWith('1') && d.length === 10) d = '20' + d;
  return /^201[0125]\d{8}$/.test(d) ? d : '';
}
const showPhone = (p) => (p && p.startsWith('20') ? '0' + p.slice(2) : p || '');
/** straight-line distance in km (haversine). Shown as "about X km", never as a road distance. */
function km(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371, t = Math.PI / 180, dLa = (b.lat - a.lat) * t, dLo = (b.lng - a.lng) * t;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* ---------- icons (inline SVG) ---------- */
const IC = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  cart: '<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2"/><circle cx="10" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  chef: '<path d="M7 14a4 4 0 1 1 1.5-7.7A4.5 4.5 0 0 1 16.5 6 4 4 0 1 1 17 14"/><path d="M7 14v6h10v-6M7 17h10"/>',
  bike: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M5.5 17 9 9h5l4.5 8M12 9l-1-3H8M14 9l2-3h2"/>',
  money: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
  wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 8h-6a3 3 0 0 0 0 6h6z"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.3 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  chev: '<path d="m15 6-6 6 6 6"/>',
  chevr: '<path d="m9 6 6 6-6 6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-2-1-1 .8a4 4 0 0 1-2.1-2.1l.8-1-1-2z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z"/>',
  refund: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
  doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
  ticket: '<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/>',
  flame: '<path d="M12 21c4 0 7-2.7 7-6.6 0-3.9-3.2-6.2-4.4-9.4-1.9 1.6-2.6 3.4-2.6 5-1.4-.9-2.1-2.4-2.3-3.6C7.6 8.3 5 10.8 5 14.4 5 18.3 8 21 12 21z"/>',
  print: '<path d="M6 9V3h12v6M6 18H4v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7h-2"/><rect x="6" y="14" width="12" height="7"/>',
  power: '<path d="M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0"/>',
  reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 5 5v6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>'
};
const ic = (n, cls) => `<svg class="i ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || ''}</svg>`;
const starIc = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
const starsHTML = (v, count) => `<span class="stars">${starIc}${v ? r1(v) : tr('جديد', 'New')}${count ? `<span class="faint xs" style="font-weight:400">(${count})</span>` : ''}</span>`;

/* ---------- brand: a round sofra table seen from above, with a steaming pot ---------- */
const BRAND = { name: 'My Sofra', ar: 'سفرتي', tagline: { ar: 'أكل بيتي من مطابخ حواليك', en: 'Home cooking from kitchens near you' } };
const brandMark = () => `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="34" r="27" fill="#B5482F"/><circle cx="32" cy="34" r="21" fill="#FBF6EE"/><circle cx="32" cy="34" r="21" fill="none" stroke="#E3A33B" stroke-width="2.4" stroke-dasharray="3 4"/><path d="M19 36h26a13 9 0 0 1-26 0z" fill="#55703F"/><rect x="17" y="33.5" width="30" height="3.5" rx="1.7" fill="#435A31"/><path d="M26 28c-2-2.5 2-4 0-7M32 28c-2-2.5 2-4 0-7M38 28c-2-2.5 2-4 0-7" stroke="#E3A33B" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>`;
const brandLogo = (dark) => `<span class="logo" ${dark ? 'style="color:#fff"' : ''}>${brandMark()}<span>My Sofra<small ${dark ? 'style="color:#E9DED2"' : ''}>${tr('سفرتي · أكل بيتي', 'Home-cooked, nearby')}</small></span></span>`;

/* ---------- food artwork: warm gradient plates with an emoji dish (no third-party photo hosting) ---------- */
const DISH_EMOJI = { mahshi: '🫑', molokhia: '🥬', grill: '🍢', chicken: '🍗', fish: '🐟', koshari: '🍝', fatta: '🍚', pastry: '🥐', sweets: '🍮', breakfast: '🍳', salad: '🥗', drink: '🥤', soup: '🍲', pizza: '🍕', sandwich: '🥙', rice: '🍛', cake: '🎂', bread: '🫓', meat: '🥩', default: '🍽️' };
const ART_BG = [['#F6D7A6', '#E8A66B'], ['#F2C7B6', '#D9785B'], ['#DCE6C8', '#93AE6E'], ['#F7E3B8', '#E3A33B'], ['#EBD5C5', '#B98063'], ['#F5D0C0', '#C9633F']];
function foodArt(kind, seed, size) {
  const [a, b] = ART_BG[Math.abs(seed || 0) % ART_BG.length]; const e = DISH_EMOJI[kind] || kind || DISH_EMOJI.default;
  const fs = size === 'lg' ? 96 : size === 'sm' ? 44 : 64;
  return `<div class="art" style="background:radial-gradient(circle at 30% 25%,${a},${b});display:grid;place-items:center"><span style="font-size:${fs}px;filter:drop-shadow(0 8px 10px rgba(0,0,0,.18))" aria-hidden="true">${esc(e)}</span></div>`;
}
const hashN = (s) => { let h = 0; String(s).split('').forEach((c) => { h = (h * 31 + c.charCodeAt(0)) | 0; }); return Math.abs(h); };
/** product / kitchen image: uploaded photo if present, otherwise artwork */
const imgOr = (src, kind, seed, size) => (src && /^(data:image\/(png|jpe?g|webp);base64,|https:\/\/[a-z0-9.-]+\.supabase\.co\/)/.test(src)
  ? `<img class="art" src="${esc(src)}" alt="" style="width:100%;height:100%;object-fit:cover">` : foodArt(kind, seed, size));
