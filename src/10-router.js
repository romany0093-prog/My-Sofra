
/* ---------- 10. Router (hash-based, role-guarded) ---------- */
const ROUTES = [
  ['/', () => viewHome()], ['/search', (p, q) => viewSearch(q)], ['/kitchen/:id', (p, q) => viewKitchen(p.id, q)], ['/cart', () => viewCart()],
  ['/pay/:id', (p) => viewPay(p.id), 'customer'], ['/login', (p, q) => viewLogin(q), 'guest'], ['/register', (p, q) => viewRegister(q), 'guest'], ['/join', () => viewJoin(), 'guest'],
  ['/register/courier', () => viewRegisterCourier(), 'guest'], ['/forgot', () => viewForgot(), 'guest'], ['/verify', (p, q) => viewVerify(q), 'auth'], ['/page/:slug', (p) => viewPage(p.slug)],
  ['/notifications', () => viewNotifications(), 'auth'],
  ['/me', () => viewMyOrders(), 'customer'], ['/me/order/:ref', (p, q) => viewMyOrder(p.ref, q), 'customer'], ['/me/addresses', (p, q) => viewAddresses(q), 'customer'], ['/me/support', () => viewSupport('me'), 'customer'], ['/me/profile', () => viewProfile('me'), 'customer'],
  ['/k', () => viewK(), 'kitchen'], ['/k/orders', (p, q) => viewKOrders(q), 'kitchen:orders'], ['/k/menu', () => viewKMenu(), 'kitchen:menu'], ['/k/finance', () => viewKFinance(), 'chef'], ['/k/subscription', () => viewKSubscription(), 'chef'],
  ['/k/reports', (p, q) => viewKReports(q), 'chef'], ['/k/reviews', () => viewKReviews(), 'chef'], ['/k/staff', () => viewKStaff(), 'chef'], ['/k/profile', () => viewKProfile(), 'chef'], ['/k/support', () => viewSupport('k'), 'kitchen'],
  ['/c', () => viewC(), 'courier'], ['/c/history', () => viewCHistory(), 'courier'], ['/c/earnings', () => viewCEarnings(), 'courier'], ['/c/profile', () => viewCProfile(), 'courier'],
  ['/admin', () => viewAdmin(), 'staff'], ['/admin/orders', (p, q) => viewAdOrders(q), 'staff'], ['/admin/kitchens', (p, q) => viewAdKitchens(q), 'admin'], ['/admin/users', (p, q) => viewAdUsers(q), 'staff'],
  ['/admin/couriers', () => viewAdCouriers(), 'staff'], ['/admin/finance', () => viewAdFinance(), 'finance'], ['/admin/plans', () => viewAdPlans(), 'admin'], ['/admin/zones', () => viewAdZones(), 'admin'],
  ['/admin/support', (p, q) => viewAdSupport(q), 'support'], ['/admin/reports', (p, q) => viewAdReports(q), 'reports'], ['/admin/audit', () => viewAdAudit(), 'admin'], ['/admin/settings', () => viewAdSettings(), 'admin']
];
function matchRoute(path) {
  for (const [pat, fn, guard] of ROUTES) {
    const a = pat.split('/'), b = path.split('/'); if (a.length !== b.length) continue;
    const p = {}; let ok = true;
    for (let i = 0; i < a.length; i++) { if (a[i][0] === ':') p[a[i].slice(1)] = decodeURIComponent(b[i]); else if (a[i] !== b[i]) { ok = false; break; } }
    if (ok) return { fn, guard, p };
  }
  return null;
}
function allowed(guard) {
  if (!guard) return true;
  if (guard === 'guest') return !ME;
  if (!ME) return false;
  if (guard === 'auth') return true;
  if (guard === 'customer') return ME.role === 'customer';
  if (guard === 'courier') return ME.role === 'courier';
  if (guard === 'chef') return ME.role === 'chef';
  if (guard === 'kitchen') return ME.role === 'chef' || ME.role === 'staff';
  if (guard.startsWith('kitchen:')) return ME.role === 'chef' || (ME.role === 'staff' && (ME.perms || []).includes(guard.split(':')[1]));
  if (guard === 'staff') return isStaffRole(ME.role);
  if (guard === 'admin') return ME.role === 'admin';
  return can(guard);
}
function route() {
  UI.menuOpen = false;
  const h = (location.hash || '#/').slice(1), [path, query] = h.split('?'); const qs = new URLSearchParams(query || '');
  const m = matchRoute(path || '/');
  if (!m) return viewNotFound();
  if (!allowed(m.guard)) {
    if (m.guard === 'guest' && ME) { location.hash = '#' + homeFor(ME); return; }
    if (!ME) { location.hash = '#/login?next=' + encodeURIComponent(h); return; }
    return page(`<div class="wrap">${empty('lock', tr('الصفحة دي مش متاحة لحسابك', 'Not available for your account'), '', `<a class="btn btn-primary" href="#${homeFor(ME)}">${tr('رجوع', 'Back')}</a>`)}</div>`);
  }
  try { m.fn(m.p, qs); } catch (e) { console.error(e); page(`<div class="wrap">${empty('alert', tr('حصل خطأ', 'Something went wrong'), esc(e.message))}</div>`); }
}

/* global events */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]'); if (!el) { if (UI.menuOpen && !e.target.closest('.menu-pop')) { UI.menuOpen = false; const p = $('.menu-pop'); if (p) p.remove(); } return; }
  const a = el.dataset.a;
  if (a === 'lang') { LANG = LANG === 'ar' ? 'en' : 'ar'; try { localStorage.setItem(LANG_KEY, LANG); } catch (x) { /* ignore */ } applyLang(); route(); return; }
  if (a === 'menu') { e.stopPropagation(); UI.menuOpen = !UI.menuOpen; const host = el.parentNode; const p = host.querySelector('.menu-pop'); if (p) p.remove(); else host.insertAdjacentHTML('beforeend', userMenu()); return; }
  if (a === 'logout') { act(null, async () => { if (CLOUD) await sb.auth.signOut(); await SVC.logout(); location.hash = '#/'; route(); }); return; }
  if (a === 'eye') { const i = el.parentNode.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; el.innerHTML = ic(i.type === 'password' ? 'eye' : 'eyeoff'); return; }
  if (a === 'reset-demo') { confirmDialog({ title: tr('إعادة ضبط التجربة؟', 'Reset demo?'), text: tr('هترجع البيانات التجريبية زي الأول وتتمسح أي طلبات عملتها.', 'Restores demo data and deletes your test orders.'), danger: true }).then((ok) => { if (ok) resetDemo(); }); return; }
  if (ACTIONS[a]) { if (el.tagName === 'A' || el.tagName === 'BUTTON') { if (el.tagName === 'A' && a !== 'jump') e.preventDefault(); } ACTIONS[a](el, e); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#layer .ov')) closeModal(); if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-a]')) { e.preventDefault(); e.target.click(); } });
window.addEventListener('hashchange', () => { closeModal(); route(); });
window.addEventListener('storage', (e) => { if (e.key === DB_KEY && !CLOUD) { loadDB(); restoreSession(); route(); } });

/* boot */
(async function boot() {
  try { if (CLOUD) await cloudInit(); else { loadDB(); restoreSession(); } } catch (e) { console.error(e); loadDB(); restoreSession(); }
  subscriptionSweep(); route();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
