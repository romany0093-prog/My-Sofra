/* ---------- 4b. Cloud mode: Supabase ----------
   When SUPA_CFG is set (and the URL has no ?demo=1) the site runs on Supabase:
   - sign-in with Supabase Auth (internal e-mail <phone>@users.mysofra.app, resolved by login_email()),
   - DB becomes a read cache of the rows Row Level Security lets this user see,
   - every SVC action calls a Postgres function (002_functions.sql) or the `account` edge function,
     then reloads the cache. The demo services in 4-store.js stay as the offline fallback. */
const SUPA_CFG = { url: 'https://fflwpuhygwmcjvwbcxmr.supabase.co', key: 'sb_publishable_mJXsmA0gYviKJu1r_3gCYw_t8Y-SJDf' };
const WANT_DEMO = /[?&]demo=1/.test(location.search);
const CLOUD = !WANT_DEMO && !!SUPA_CFG.url && typeof window.supabase !== 'undefined' && !!window.supabase.createClient;
const DEMO_MODE = !CLOUD;
const sb = CLOUD ? window.supabase.createClient(SUPA_CFG.url, SUPA_CFG.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sofra_auth' } }) : null;

const camelKey = (k) => k.replace(/_([a-z])/g, (m, c) => c.toUpperCase());
const camelRow = (r) => { const o = {}; for (const k in r) o[camelKey(k)] = r[k]; return o; };
/** "CODE: message" from Postgres → AppError(code, message) */
function cloudErr(error) {
  const m = String((error && error.message) || error || '');
  const x = m.match(/^([A-Z_]+): ([\s\S]*)$/);
  return x ? new AppError(x[1], x[2]) : new AppError(error && error.code || 'SERVER', tr('حصلت مشكلة في الاتصال، جرب تاني', 'Connection problem, try again'));
}
async function cloudRpc(fn, args) { const { data, error } = await sb.rpc(fn, args || {}); if (error) throw cloudErr(error); return data; }
async function cloudFn(action, body) {
  const { data: s } = await sb.auth.getSession();
  const r = await fetch(SUPA_CFG.url + '/functions/v1/account', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_CFG.key, Authorization: 'Bearer ' + ((s && s.session && s.session.access_token) || SUPA_CFG.key) }, body: JSON.stringify(Object.assign({ action }, body)) });
  let j = null; try { j = await r.json(); } catch (e) { /* not json */ }
  if (!r.ok) throw new AppError((j && j.code) || 'SERVER', j ? tr(j.ar, j.en) : tr('حصلت مشكلة في الاتصال، جرب تاني', 'Connection problem, try again'));
  return j;
}

/* ---------- cache ---------- */
const CLOUD_TABLES = [
  ['users', 'profiles'], ['plans', 'plans'], ['kitchens', 'kitchens'], ['sections', 'sections', 'sort'], ['products', 'products', 'sort'], ['addresses', 'addresses'],
  ['orders', 'orders', 'created_at', 1000], ['payments', 'payments', 'created_at', 1000], ['refunds', 'refunds', 'created_at', 500], ['tasks', 'tasks', 'created_at', 500],
  ['ledger', 'ledger', 'at', 3000], ['subs', 'subs'], ['reviews', 'reviews', 'at', 500], ['tickets', 'tickets', 'created_at', 300], ['notifs', 'notifs', 'at', 100], ['audit', 'audit', 'at', 300]
];
async function cloudLoad() {
  const { data: s } = await sb.auth.getSession(); const uidNow = s && s.session ? s.session.user.id : null;
  const q = CLOUD_TABLES.map(([, t, ord, lim]) => { let x = sb.from(t).select('*'); if (ord) x = x.order(ord, { ascending: ord === 'sort' }); if (lim) x = x.limit(lim); return x; });
  q.push(sb.from('settings').select('data').eq('id', 1).maybeSingle(), sb.from('areas').select('*'));
  const res = await Promise.all(q);
  const bad = res.find((r) => r.error); if (bad) throw cloudErr(bad.error);
  const db = { v: 3, otps: [], govs: GOVS };
  CLOUD_TABLES.forEach(([key], i) => { db[key] = (res[i].data || []).map(camelRow); });
  db.settings = Object.assign({}, (res[CLOUD_TABLES.length].data || {}).data || {});
  (res[CLOUD_TABLES.length + 1].data || []).forEach((a) => GOVS.forEach((g) => g.areas.forEach((x) => { if (x.id === a.id) x.fee = +a.fee; })));
  db.users.forEach((u) => { if (!u.email) u.email = ''; });
  DB = db;
  ME = uidNow ? DB.users.find((u) => u.id === uidNow) || null : null;
  if (ME && ME.status === 'suspended') { await sb.auth.signOut(); ME = null; }
}
async function cloudInit() {
  await cloudLoad();
  // keep dashboards fresh: reload when something changes server-side (cheap polling, free-plan friendly)
  setInterval(async () => { if (document.hidden || $('#layer .ov')) return; const before = JSON.stringify([DB.orders.length, DB.tasks.length, DB.notifs.length, DB.orders.map((o) => o.updatedAt).join()]); try { await cloudLoad(); } catch (e) { return; } if (JSON.stringify([DB.orders.length, DB.tasks.length, DB.notifs.length, DB.orders.map((o) => o.updatedAt).join()]) !== before) route(); }, 20000);
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { ME = null; } });
}
/** call a server function, then refresh the cache */
const viaRpc = (fn, args) => cloudRpc(fn, args).then(async (r) => { await cloudLoad(); return r && typeof r === 'object' && !Array.isArray(r) ? camelRow(r) : r; });
const orderFresh = (r) => (r && r.id ? byId('orders', r.id) || r : r);

if (CLOUD) {
  /* auth */
  SVC.login = async (id, pw) => {
    const email = await cloudRpc('login_email', { p_id: String(id || '').trim() });
    const { error } = await sb.auth.signInWithPassword({ email, password: pw });
    if (error) fail('BAD_LOGIN', 'بيانات الدخول غير صحيحة', 'Wrong login details');
    await cloudLoad();
    if (!ME) { await sb.auth.signOut(); fail('SUSPENDED', 'الحساب موقوف، كلم الدعم', 'Account suspended, contact support'); }
    return ME;
  };
  SVC.logout = async () => { await sb.auth.signOut(); ME = null; await cloudLoad(); };
  SVC.register = async (f) => {
    await cloudFn('signup', f);
    const { error } = await sb.auth.signInWithPassword({ email: normPhone(f.phone) + '@users.mysofra.app', password: f.password });
    if (error) throw cloudErr(error);
    await cloudLoad(); return ME;
  };
  SVC.sendOtp = async (phone, purpose) => cloudFn('otp_send', { phone, purpose });
  SVC.verifyOtp = async (phone, code) => { await cloudFn('otp_verify', { phone, code }); await cloudLoad(); return true; };
  SVC.resetPassword = async (phone, code, pw) => { await cloudFn('reset', { phone, code, password: pw }); return true; };
  SVC.updateProfile = async (f) => {
    if (f.newPassword) {
      need(f.newPassword.length >= 8, 'PW', 'كلمة المرور ٨ أحرف على الأقل', 'Min 8 characters');
      const { error: e1 } = await sb.auth.signInWithPassword({ email: ME.phone + '@users.mysofra.app', password: f.oldPassword || '' });
      if (e1) fail('PW', 'كلمة المرور الحالية غلط', 'Current password is wrong');
      const { error: e2 } = await sb.auth.updateUser({ password: f.newPassword }); if (e2) throw cloudErr(e2);
    }
    if (ME.role === 'courier' && (f.vehicle || f.areas)) await cloudRpc('courier_profile', { p_name: String(f.name || ME.name).trim(), p_vehicle: f.vehicle || ME.vehicle, p_areas: [].concat(f.areas || ME.areas || []).filter(Boolean) });
    else await cloudRpc('update_profile', { p_name: String(f.name || ME.name).trim(), p_email: f.email !== undefined ? f.email : ME.email || '' });
    await cloudLoad(); return ME;
  };
  /* addresses */
  SVC.saveAddress = (f) => viaRpc('save_address', { f });
  SVC.deleteAddress = (id) => viaRpc('delete_address', { p_id: id });
  SVC.setDefaultAddress = (id) => viaRpc('set_default_address', { p_id: id });
  /* orders and payments */
  SVC.placeOrder = async ({ addressId, payMethod, deliveryMode, notes, idemKey }) => {
    need(CART.items.length, 'EMPTY', 'السلة فاضية', 'Cart is empty');
    const items = CART.items.map((i) => ({ productId: i.productId, variantId: i.variantId, addons: i.addons, qty: i.qty, note: i.note, unitSeen: i.unitSeen }));
    const o = await viaRpc('place_order', { p_kitchen: CART.kitchenId, p_items: items, p_address: addressId, p_pay: payMethod, p_delivery: deliveryMode, p_notes: notes || '', p_idem: idemKey || uid('idem') });
    clearCart(); return orderFresh(o);
  };
  SVC.paymentResult = async (orderId, ok) => orderFresh(await viaRpc('simulate_payment', { p_order: orderId, p_ok: !!ok }));
  SVC.retryPayment = async (orderId) => orderFresh(await viaRpc('retry_payment', { p_order: orderId }));
  SVC.switchToCash = async (orderId) => orderFresh(await viaRpc('switch_to_cash', { p_order: orderId }));
  SVC.kitchenDecision = async (orderId, accept, data) => orderFresh(await viaRpc('kitchen_decision', { p_order: orderId, p_accept: !!accept, p_eta: data && data.eta ? +data.eta : null, p_reason: (data && data.reason) || null }));
  SVC.kitchenAdvance = async (orderId, to) => orderFresh(await viaRpc('kitchen_advance', { p_order: orderId, p_to: to }));
  SVC.customerCancel = async (orderId, reason) => orderFresh(await viaRpc('customer_cancel', { p_order: orderId, p_reason: reason || '' }));
  SVC.adminCancel = async (orderId, reason, pct) => orderFresh(await viaRpc('admin_cancel', { p_order: orderId, p_reason: reason || '', p_pct: pct == null ? null : +pct }));
  SVC.partialRefund = (orderId, amount, reason, bearer) => viaRpc('partial_refund', { p_order: orderId, p_amount: +amount, p_reason: reason || '', p_bearer: bearer || 'none' });
  SVC.processRefund = (refundId, ok) => viaRpc('process_refund', { p_refund: refundId, p_ok: !!ok });
  /* couriers */
  SVC.courierOnline = (on) => viaRpc('courier_online', { p_on: !!on });
  SVC.acceptTask = (taskId) => viaRpc('accept_task', { p_task: taskId });
  SVC.courierStep = (taskId, step, data) => viaRpc('courier_step', { p_task: taskId, p_step: step, p_cash: data && data.cash != null && data.cash !== '' ? +data.cash : null, p_reason: (data && data.reason) || null });
  SVC.reassign = (orderId, courierId) => viaRpc('reassign', { p_order: orderId, p_courier: courierId || null });
  /* kitchen */
  SVC.saveSection = (kId, f) => viaRpc('save_section', { p_id: f.id || null, p_ar: f.ar, p_en: f.en || f.ar });
  SVC.deleteSection = (id) => viaRpc('delete_section', { p_id: id });
  SVC.saveProduct = (kId, f) => viaRpc('save_product', { f });
  SVC.toggleProduct = (id) => viaRpc('toggle_product', { p_id: id });
  SVC.deleteProduct = (id) => viaRpc('delete_product', { p_id: id });
  SVC.saveKitchen = (kId, f) => viaRpc('save_kitchen', { f });
  SVC.setKitchenStatus = (kId, st) => viaRpc('set_kitchen_status', { p_status: st });
  SVC.addStaff = async (kId, f) => { await cloudFn('staff', f); await cloudLoad(); };
  SVC.removeStaff = (userId) => viaRpc('remove_staff', { p_user: userId });
  SVC.subscribe = (kId, planId) => viaRpc('subscribe', { p_plan: planId });
  /* reviews and support */
  SVC.review = (orderId, rating, text) => viaRpc('review_order', { p_order: orderId, p_rating: +rating, p_text: text || '' });
  SVC.replyReview = (id, text) => viaRpc('reply_review', { p_id: id, p_text: text || '' });
  SVC.openTicket = (f) => viaRpc('open_ticket', { p_order: f.orderId || null, p_category: f.category || 'other', p_text: f.text || '', p_dispute: !!f.dispute });
  SVC.ticketMessage = (id, text, status, resolution) => viaRpc('ticket_message', { p_ticket: id, p_text: text || '', p_status: status || null, p_resolution: resolution || null });
  /* admin */
  SVC.reviewKitchen = (kId, decision, note) => viaRpc('review_kitchen', { p_kitchen: kId, p_decision: decision, p_note: note || '' });
  SVC.setKitchenCommission = (kId, val) => viaRpc('set_kitchen_commission', { p_kitchen: kId, p_value: val === '' || val == null ? null : +val });
  SVC.setUserStatus = (userId, st) => viaRpc('set_user_status', { p_user: userId, p_status: st });
  SVC.savePlan = (f) => viaRpc('save_plan', { f });
  SVC.saveSettings = (f) => viaRpc('save_settings', { f });
  SVC.saveAreaFee = (areaId, fee) => viaRpc('save_area_fee', { p_area: areaId, p_fee: +fee });
  SVC.recordPayout = (party, partyId, amount, note) => viaRpc('record_payout', { p_party: party, p_party_id: partyId, p_amount: +amount, p_note: note || '' });
  SVC.markRead = async () => { DB.notifs.forEach((n) => { if (n.to === (ME && ME.id)) n.read = true; }); cloudRpc('mark_read').catch(() => {}); };
}
