
/* ---------- 4. Data layer + business services ----------
   Demo mode: DB lives in localStorage and the services below run in the browser.
   Cloud mode (4b): the same services call Postgres functions in Supabase, which enforce the
   same rules with Row Level Security; DB is then a read cache of what the user may see. */
const DB_KEY = 'sofra_db_v3', SES_KEY = 'sofra_session', CART_KEY = 'sofra_cart';
let DB = null, ME = null;
function loadDB() {
  try { const raw = localStorage.getItem(DB_KEY); if (raw) { const d = JSON.parse(raw); if (d && d.v === 3) { DB = d; return; } } } catch (e) { /* corrupt → reseed */ }
  DB = seedDB(); saveDB();
}
function saveDB() { if (typeof CLOUD !== 'undefined' && CLOUD) return; try { localStorage.setItem(DB_KEY, JSON.stringify(DB)); } catch (e) { console.warn('storage full', e); } }
function resetDemo() { localStorage.removeItem(DB_KEY); localStorage.removeItem(CART_KEY); localStorage.removeItem(SES_KEY); location.hash = '#/'; location.reload(); }

/* ---------- errors ---------- */
class AppError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
const fail = (code, ar, en) => { throw new AppError(code, tr(ar, en)); };
const need = (cond, code, ar, en) => { if (!cond) fail(code, ar, en); };

/* ---------- lookups ---------- */
const byId = (col, id) => (DB[col] || []).find((x) => x.id === id) || null;
const userById = (id) => byId('users', id);
const kitchenById = (id) => byId('kitchens', id);
const productById = (id) => byId('products', id);
const planById = (id) => byId('plans', id);
const orderByRef = (ref) => DB.orders.find((o) => o.ref === ref) || null;
const areaName = (id) => { const a = areaById(id); return a ? L(a.name) : id || ''; };
const govName = (id) => { const g = GOVS.find((x) => x.id === id); return g ? L(g.name) : id || ''; };
const myKitchen = () => (ME && (ME.role === 'chef' || ME.role === 'staff') ? kitchenById(ME.kitchenId) : null);
const isStaffRole = (r) => ['admin', 'finance', 'support'].includes(r);
const can = (perm) => {
  if (!ME) return false;
  if (ME.role === 'admin') return true;
  const P = { finance: ['finance', 'orders.view', 'refunds', 'reports'], support: ['support', 'orders.view', 'users.view', 'reassign'], chef: ['kitchen'], staff: ['kitchen'] };
  return (P[ME.role] || []).includes(perm);
};

/* ---------- kitchen availability ---------- */
function subValid(k) { return !!k.subEnd && new Date(k.subEnd) > new Date(); }
function inHours(k, at) {
  const d = at ? new Date(at) : new Date(); const m = d.getHours() * 60 + d.getMinutes();
  const [oh, om] = (k.open || '00:00').split(':').map(Number), [ch, cm] = (k.close || '23:59').split(':').map(Number);
  const o = oh * 60 + om, c = ch * 60 + cm; return c > o ? m >= o && m < c : m >= o || m < c;
}
/** what the customer sees: open | busy | closed | unavailable (suspended, pending, expired) */
function kitchenState(k) {
  if (!k || k.status === 'pending' || k.status === 'suspended') return 'unavailable';
  if (!subValid(k)) return 'unavailable';
  if (k.status === 'busy') return 'busy';
  if (k.status === 'closed' || !inHours(k)) return 'closed';
  return 'open';
}
const K_STATE = { open: ['b-ok', 'مفتوح', 'Open'], busy: ['b-warn', 'مزدحم', 'Busy'], closed: ['', 'مغلق الآن', 'Closed now'], unavailable: ['b-bad', 'غير متاح', 'Unavailable'] };
const kStateBadge = (k) => { const s = K_STATE[kitchenState(k)]; return `<span class="badge ${s[0]}">${tr(s[1], s[2])}</span>`; };
const K_STATUS = { pending: ['b-warn', 'قيد المراجعة', 'Pending'], active: ['b-ok', 'مفعّل', 'Active'], busy: ['b-warn', 'مزدحم', 'Busy'], closed: ['', 'مغلق', 'Closed'], suspended: ['b-bad', 'موقوف', 'Suspended'], rejected: ['b-bad', 'مرفوض', 'Rejected'] };
const kStatusBadge = (s) => { const x = K_STATUS[s] || ['', s, s]; return `<span class="badge ${x[0]}">${tr(x[1], x[2])}</span>`; };
function servesArea(k, areaId) { return !areaId || (k.areasServed || []).includes(areaId) || k.area === areaId; }
function deliveryOptions(k, areaId) {
  const a = areaById(areaId); const out = [];
  if (k.platformDelivery && a) out.push({ mode: 'platform', fee: a.fee });
  if (k.selfDelivery) out.push({ mode: 'kitchen', fee: k.deliveryFee != null ? k.deliveryFee : 20 });
  return out;
}
const kitchenRate = (k) => (k.commission == null ? DB.settings.commissionRate : k.commission);

/* ---------- order states ---------- */
const OS = {
  pending_payment: ['b-warn', 'في انتظار الدفع', 'Pending payment'], new: ['b-brand', 'طلب جديد', 'New order'], accepted: ['b-info', 'تم القبول', 'Accepted'],
  rejected: ['b-bad', 'مرفوض', 'Rejected'], preparing: ['b-info', 'جاري التجهيز', 'Preparing'], ready: ['b-ok', 'جاهز للاستلام', 'Ready for pickup'],
  courier_assigned: ['b-info', 'تم تعيين مندوب', 'Courier assigned'], picked_up: ['b-info', 'المندوب استلم الطلب', 'Picked up'], out_for_delivery: ['b-info', 'في الطريق إليك', 'Out for delivery'],
  delivered: ['b-ok', 'تم التسليم', 'Delivered'], cancelled: ['b-bad', 'ملغي', 'Cancelled'], payment_failed: ['b-bad', 'فشل الدفع', 'Payment failed'],
  delivery_failed: ['b-bad', 'تعذر التسليم', 'Delivery failed'], disputed: ['b-warn', 'عليه نزاع', 'Disputed']
};
const osBadge = (s) => { const x = OS[s] || ['', s, s]; return `<span class="badge ${x[0]}">${tr(x[1], x[2])}</span>`; };
const PS = { pending: ['b-warn', 'في انتظار الدفع', 'Pending'], paid: ['b-ok', 'مدفوع', 'Paid'], failed: ['b-bad', 'فشل', 'Failed'], refund_pending: ['b-warn', 'استرداد قيد التنفيذ', 'Refund pending'], refunded: ['', 'تم الاسترداد', 'Refunded'], partially_refunded: ['b-info', 'استرداد جزئي', 'Partially refunded'], cash_pending: ['b-warn', 'كاش عند الاستلام', 'Cash pending'], cash_collected: ['b-ok', 'تم تحصيل الكاش', 'Cash collected'], void: ['', 'لا يوجد', 'None'] };
const psBadge = (s) => { const x = PS[s] || ['', s, s]; return `<span class="badge ${x[0]}">${tr(x[1], x[2])}</span>`; };
const ACTIVE_OS = ['pending_payment', 'new', 'accepted', 'preparing', 'ready', 'courier_assigned', 'picked_up', 'out_for_delivery'];
/** allowed transitions and who may make them (kitchen = chef or staff of that kitchen) */
const FLOW = {
  pending_payment: { new: ['system'], payment_failed: ['system'], cancelled: ['customer', 'system', 'admin'] },
  payment_failed: { pending_payment: ['customer'], cancelled: ['customer', 'system'] },
  new: { accepted: ['kitchen'], rejected: ['kitchen'], cancelled: ['customer', 'admin'] },
  accepted: { preparing: ['kitchen'], cancelled: ['admin', 'kitchen'] },
  preparing: { ready: ['kitchen'], cancelled: ['admin'] },
  ready: { courier_assigned: ['system'], out_for_delivery: ['kitchen'], cancelled: ['admin'] },
  courier_assigned: { picked_up: ['courier'], ready: ['admin', 'system'], cancelled: ['admin'] },
  picked_up: { out_for_delivery: ['courier'] },
  out_for_delivery: { delivered: ['courier', 'kitchen'], delivery_failed: ['courier', 'kitchen'] },
  delivery_failed: { out_for_delivery: ['admin', 'kitchen'], cancelled: ['admin'] },
  delivered: { disputed: ['admin', 'support'] },
  disputed: { delivered: ['admin', 'support'] }
};
function actorOf(o) {
  if (!ME) return 'system';
  if (ME.role === 'customer' && o.customerId === ME.id) return 'customer';
  if ((ME.role === 'chef' || ME.role === 'staff') && ME.kitchenId === o.kitchenId) return 'kitchen';
  if (ME.role === 'courier' && o.courierId === ME.id) return 'courier';
  if (ME.role === 'admin') return 'admin';
  if (ME.role === 'support') return 'support';
  return 'none';
}
function canMove(o, to, actor) { const f = FLOW[o.status]; return !!(f && f[to] && f[to].includes(actor)); }

/* ---------- notifications + audit ---------- */
function notify(to, title, body, link) { if (!to) return; DB.notifs.unshift({ id: uid('n'), to, title, body: body || '', link: link || '', read: false, at: iso(Date.now()) }); }
function notifyRole(role, title, body, link) { DB.users.filter((u) => u.role === role || (role === 'admin' && u.role === 'admin')).forEach((u) => notify(u.id, title, body, link)); }
function audit(action, entity, data) { DB.audit.unshift({ id: uid('au'), at: iso(Date.now()), by: ME ? ME.id : 'system', action, entity, data: data || null }); if (DB.audit.length > 800) DB.audit.length = 800; }
const myNotifs = () => (ME ? DB.notifs.filter((n) => n.to === ME.id) : []);
const unreadCount = () => myNotifs().filter((n) => !n.read).length;

/* ---------- ledger: every money movement is a row; balances are sums, never edited directly ---------- */
function ledger(party, partyId, type, amount, orderId, note) {
  if (!amount) return;
  DB.ledger.push({ id: uid('l'), ref: 'LG-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase(), party, partyId, type, amount: round2(amount), currency: 'EGP', orderId: orderId || null, at: iso(Date.now()), settled: false, note: note || '' });
}
const balanceOf = (party, id) => round2(sum(DB.ledger.filter((l) => l.party === party && l.partyId === id), (l) => l.amount));
const LEDGER_T = { order_net: ['صافي طلب', 'Order net'], commission: ['عمولة', 'Commission'], delivery_fee: ['رسوم توصيل', 'Delivery fee'], courier_fee: ['أجر توصيل', 'Delivery pay'], cash_collected: ['كاش محصّل (مستحق للمنصة)', 'Cash collected (owed)'], payout: ['تحويل / تسوية', 'Payout / settlement'], refund: ['استرداد', 'Refund'], subscription: ['اشتراك', 'Subscription'], adjustment: ['تسوية يدوية', 'Adjustment'] };

/* ---------- session ---------- */
function setSession(u) { ME = u; try { if (u) localStorage.setItem(SES_KEY, u.id); else localStorage.removeItem(SES_KEY); } catch (e) { /* private mode */ } }
function restoreSession() { try { const id = localStorage.getItem(SES_KEY); if (id) ME = userById(id); } catch (e) { ME = null; } }

/* ---------- cart: one kitchen per order ---------- */
let CART = (() => { try { return JSON.parse(localStorage.getItem(CART_KEY)) || { kitchenId: null, items: [] }; } catch (e) { return { kitchenId: null, items: [] }; } })();
function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(CART)); } catch (e) { /* ignore */ } }
function lineUnit(p, variantId, addonIds) {
  const v = (p.variants || []).find((x) => x.id === variantId); let u = p.price + (v ? v.delta : 0);
  (addonIds || []).forEach((a) => { const ad = (p.addons || []).find((x) => x.id === a); if (ad) u += ad.price; });
  return u;
}
const cartCount = () => sum(CART.items, (i) => i.qty);
const cartSubtotal = () => sum(CART.items, (i) => { const p = productById(i.productId); return p ? lineUnit(p, i.variantId, i.addons) * i.qty : 0; });
function addToCart(p, qty, variantId, addons, note) {
  if (CART.kitchenId && CART.kitchenId !== p.kitchenId && CART.items.length) return false;
  CART.kitchenId = p.kitchenId;
  const key = p.id + '|' + (variantId || '') + '|' + (addons || []).slice().sort().join(',') + '|' + (note || '');
  const ex = CART.items.find((i) => i.key === key);
  if (ex) ex.qty += qty; else CART.items.push({ key, productId: p.id, qty, variantId: variantId || null, addons: addons || [], note: note || '', unitSeen: lineUnit(p, variantId, addons) });
  saveCart(); return true;
}
function clearCart() { CART = { kitchenId: null, items: [] }; saveCart(); }

/* =====================================================================
   SERVICES. Each one checks permissions and state itself, like the server functions do.
   ===================================================================== */
const SVC = {};
const now = () => iso(Date.now());

/* --- auth --- */
SVC.login = async (id, pw) => {
  const q = String(id || '').trim().toLowerCase(), ph = normPhone(q);
  const u = DB.users.find((x) => x.username === q || (ph && x.phone === ph) || (x.email && x.email.toLowerCase() === q));
  need(u && u.password === pw, 'BAD_LOGIN', 'بيانات الدخول غير صحيحة', 'Wrong login details');
  need(u.status !== 'suspended', 'SUSPENDED', 'الحساب موقوف، كلم الدعم', 'Account suspended, contact support');
  if (!DB.settings.demoAccounts && ['sara', 'mohamed', 'ahmed', 'youssef', 'om_ali'].includes(u.username)) fail('DEMO_OFF', 'الحسابات التجريبية مقفولة', 'Demo accounts are disabled');
  setSession(u); return u;
};
SVC.logout = async () => { setSession(null); };
SVC.register = async (f) => {
  const phone = normPhone(f.phone); need(phone, 'PHONE', 'رقم موبايل مصري غير صحيح', 'Invalid Egyptian mobile number');
  const username = String(f.username || '').trim().toLowerCase();
  need(/^[a-z0-9_.]{3,20}$/.test(username), 'USERNAME', 'اسم المستخدم من ٣ لـ ٢٠ حرف إنجليزي أو أرقام', 'Username: 3–20 letters/digits');
  need(!DB.users.some((u) => u.phone === phone), 'PHONE_TAKEN', 'رقم الموبايل مسجل قبل كده', 'Phone already registered');
  need(!DB.users.some((u) => u.username === username), 'USER_TAKEN', 'اسم المستخدم مستخدم', 'Username taken');
  need(String(f.password || '').length >= 8, 'PW', 'كلمة المرور ٨ أحرف على الأقل', 'Password must be at least 8 characters');
  const role = f.role === 'chef' ? 'chef' : f.role === 'courier' ? 'courier' : 'customer';
  const u = { id: uid('u'), role, name: String(f.name).trim(), username, phone, email: f.email || '', password: f.password, phoneVerified: false, status: role === 'courier' ? 'pending' : 'active', createdAt: now() };
  if (role === 'courier') Object.assign(u, { vehicle: f.vehicle || 'motorcycle', online: false, areas: [].concat(f.areas || []).filter(Boolean), nationalId: f.nationalId || '' });
  DB.users.push(u);
  if (role === 'chef') {
    const a = areaById(f.area); need(a, 'AREA', 'اختار المنطقة', 'Choose an area');
    const k = { id: uid('k'), ownerId: u.id, name: { ar: f.kitchenName, en: f.kitchenNameEn || f.kitchenName }, type: f.type === 'commercial' ? 'commercial' : 'home', gov: a.gov, area: a.id, lat: +f.lat || a.lat, lng: +f.lng || a.lng,
      areasServed: [a.id], cuisines: [].concat(f.cuisines || []).filter(Boolean), art: 'default', bio: { ar: f.bio || '', en: '' }, color: '#B5482F', status: 'pending', open: '12:00', close: '22:00', selfDelivery: true, platformDelivery: false,
      minOrder: 0, prepMin: 45, commission: null, rating: 0, ratingCount: 0, planId: 'starter', subEnd: null, phone, whatsapp: normPhone(f.whatsapp) || phone, address: { ar: f.address || '', en: '' }, docs: [], createdAt: now() };
    DB.kitchens.push(k); u.kitchenId = k.id;
    notifyRole('admin', tr('مطبخ جديد في انتظار المراجعة', 'New kitchen awaiting review'), L(k.name), '#/admin/kitchens');
  }
  if (role === 'courier') notifyRole('admin', tr('مندوب جديد في انتظار المراجعة', 'New courier awaiting review'), u.name, '#/admin/couriers');
  audit('register', 'user:' + u.id, { role }); setSession(u); saveDB(); return u;
};
/** WhatsApp OTP. Demo mode: the code is generated here and shown on screen. Cloud: sent by Supabase Auth (Twilio WhatsApp). */
SVC.sendOtp = async (phone) => {
  const p = normPhone(phone); need(p, 'PHONE', 'رقم غير صحيح', 'Invalid number');
  const recent = DB.otps.filter((o) => o.phone === p && Date.now() - new Date(o.at) < 10 * 6e4);
  need(recent.length < 3, 'RATE', 'طلبت كود كتير، استنى ١٠ دقايق', 'Too many codes, wait 10 minutes');
  const last = recent[0]; need(!last || Date.now() - new Date(last.at) > 45e3, 'WAIT', 'استنى شوية قبل ما تطلب كود تاني', 'Please wait before requesting another code');
  const code = String(Math.floor(100000 + Math.random() * 900000));
  DB.otps.unshift({ phone: p, code, at: now(), tries: 0 }); saveDB(); return { demoCode: code };
};
SVC.verifyOtp = async (phone, code) => {
  const p = normPhone(phone); const o = DB.otps.find((x) => x.phone === p);
  need(o && Date.now() - new Date(o.at) < 10 * 6e4, 'EXPIRED', 'الكود انتهى، اطلب كود جديد', 'Code expired, request a new one');
  o.tries++; need(o.tries <= 5, 'TRIES', 'محاولات كتير، اطلب كود جديد', 'Too many attempts');
  need(o.code === String(code).trim(), 'BAD_CODE', 'الكود غلط', 'Wrong code');
  const u = DB.users.find((x) => x.phone === p); if (u) { u.phoneVerified = true; if (ME && ME.id === u.id) ME = u; }
  DB.otps = DB.otps.filter((x) => x.phone !== p); saveDB(); return true;
};
SVC.resetPassword = async (phone, code, pw) => {
  await SVC.verifyOtp(phone, code); need(String(pw).length >= 8, 'PW', 'كلمة المرور ٨ أحرف على الأقل', 'Min 8 characters');
  const u = DB.users.find((x) => x.phone === normPhone(phone)); need(u, 'NF', 'مفيش حساب بالرقم ده', 'No account with this number');
  u.password = pw; u.sessionsRevokedAt = now(); saveDB(); return true;
};
SVC.updateProfile = async (f) => {
  need(ME, 'AUTH', 'سجل دخول', 'Sign in');
  ME.name = String(f.name || ME.name).trim(); if (f.email !== undefined) ME.email = f.email;
  if (f.newPassword) { need(ME.password === f.oldPassword, 'PW', 'كلمة المرور الحالية غلط', 'Current password is wrong'); need(f.newPassword.length >= 8, 'PW', 'كلمة المرور ٨ أحرف على الأقل', 'Min 8 characters'); ME.password = f.newPassword; }
  saveDB(); return ME;
};

/* --- addresses --- */
SVC.saveAddress = async (f) => {
  need(ME, 'AUTH', 'سجل دخول', 'Sign in');
  const a = areaById(f.area); need(a, 'AREA', 'اختار المنطقة', 'Choose area');
  ['street', 'building', 'floor', 'apt'].forEach((k) => need(String(f[k] || '').trim(), 'REQ', 'كمّل بيانات العنوان', 'Complete the address'));
  const phone = normPhone(f.phone) || ME.phone;
  let ad = f.id ? DB.addresses.find((x) => x.id === f.id && x.userId === ME.id) : null;
  const mine = DB.addresses.filter((x) => x.userId === ME.id);
  const data = { label: f.label || 'home', name: f.name || ME.name, phone, gov: a.gov, area: a.id, street: f.street, building: f.building, floor: f.floor, apt: f.apt, landmark: f.landmark || '', lat: +f.lat || a.lat, lng: +f.lng || a.lng };
  if (ad) Object.assign(ad, data); else { ad = Object.assign({ id: uid('ad'), userId: ME.id, isDefault: !mine.length }, data); DB.addresses.push(ad); }
  if (f.isDefault) mine.concat(ad).forEach((x) => { x.isDefault = x.id === ad.id; });
  saveDB(); return ad;
};
SVC.deleteAddress = async (id) => {
  const ad = DB.addresses.find((x) => x.id === id && x.userId === ME.id); need(ad, 'NF', 'العنوان مش موجود', 'Not found');
  DB.addresses = DB.addresses.filter((x) => x !== ad);
  if (ad.isDefault) { const n = DB.addresses.find((x) => x.userId === ME.id); if (n) n.isDefault = true; }
  saveDB();
};
SVC.setDefaultAddress = async (id) => { DB.addresses.filter((x) => x.userId === ME.id).forEach((x) => { x.isDefault = x.id === id; }); saveDB(); };
const myAddresses = () => (ME ? DB.addresses.filter((a) => a.userId === ME.id) : []);
const defaultAddress = () => myAddresses().find((a) => a.isDefault) || myAddresses()[0] || null;

/* --- checkout: re-prices every line on the "server", one kitchen per order, idempotent --- */
SVC.placeOrder = async ({ addressId, payMethod, deliveryMode, notes, idemKey }) => {
  need(ME && ME.role === 'customer', 'AUTH', 'سجل دخول كعميل', 'Sign in as a customer');
  need(ME.phoneVerified, 'PHONE_UNVERIFIED', 'أكّد رقم موبايلك الأول', 'Verify your phone first');
  const dup = DB.orders.find((o) => o.idemKey === idemKey && o.customerId === ME.id);
  if (dup) return dup; // double click / retry → same order, never a second one
  need(CART.items.length, 'EMPTY', 'السلة فاضية', 'Cart is empty');
  const k = kitchenById(CART.kitchenId); need(k, 'NF', 'المطبخ مش موجود', 'Kitchen not found');
  need(kitchenState(k) === 'open', 'K_CLOSED', 'المطبخ مش بيستقبل طلبات دلوقتي', 'The kitchen is not taking orders now');
  const ad = DB.addresses.find((a) => a.id === addressId && a.userId === ME.id); need(ad, 'ADDR', 'اختار عنوان التوصيل', 'Choose a delivery address');
  need(servesArea(k, ad.area), 'AREA', 'المطبخ مش بيوصّل لمنطقتك', 'The kitchen does not deliver to your area');
  const opt = deliveryOptions(k, ad.area).find((x) => x.mode === deliveryMode); need(opt, 'DELIVERY', 'طريقة التوصيل مش متاحة', 'Delivery option not available');
  need(['online', 'cod'].includes(payMethod), 'PAY', 'اختار طريقة الدفع', 'Choose payment method');
  const changed = [];
  const items = CART.items.map((i) => {
    const p = productById(i.productId); need(p && p.kitchenId === k.id, 'NF', 'صنف مش موجود', 'Item missing');
    need(p.available, 'UNAVAILABLE', `«${L(p.name)}» مش متاح دلوقتي`, `"${L(p.name)}" is unavailable`);
    const unit = lineUnit(p, i.variantId, i.addons); if (unit !== i.unitSeen) changed.push(L(p.name));
    const v = (p.variants || []).find((x) => x.id === i.variantId);
    return { productId: p.id, name: p.name, desc: p.desc, unit, qty: clamp(+i.qty | 0, 1, 50), variant: v ? v.name : null, addons: (i.addons || []).map((a) => { const x = p.addons.find((y) => y.id === a); return x ? { name: x.name, price: x.price } : null; }).filter(Boolean), note: i.note || '', lineTotal: unit * clamp(+i.qty | 0, 1, 50) };
  });
  if (changed.length) { CART.items.forEach((i) => { const p = productById(i.productId); i.unitSeen = lineUnit(p, i.variantId, i.addons); }); saveCart(); fail('PRICE_CHANGED', 'السعر اتغير لـ: ' + changed.join('، ') + '. راجع السلة.', 'Price changed for: ' + changed.join(', ') + '. Please review.'); }
  const subtotal = sum(items, (x) => x.lineTotal);
  need(subtotal >= (k.minOrder || 0), 'MIN', `الحد الأدنى للطلب ${money(k.minOrder)}`, `Minimum order ${money(k.minOrder)}`);
  const rate = kitchenRate(k), commission = round2(subtotal * rate / 100);
  const o = { id: uid('o'), ref: 'MS-' + (1040 + DB.orders.length + Math.floor(Math.random() * 9)), customerId: ME.id, kitchenId: k.id, address: Object.assign({}, ad), items, subtotal, deliveryFee: opt.fee, discount: 0, total: subtotal + opt.fee,
    commissionRate: rate, commission, kitchenNet: round2(subtotal - commission), payMethod, payStatus: payMethod === 'online' ? 'pending' : 'cash_pending', status: payMethod === 'online' ? 'pending_payment' : 'new',
    deliveryMode, prepEta: null, notes: String(notes || '').slice(0, 300), idemKey, courierId: null, cashCollector: payMethod === 'cod' ? (deliveryMode === 'platform' ? 'courier' : 'kitchen') : null, createdAt: now(), updatedAt: now(),
    history: [{ from: null, to: payMethod === 'online' ? 'pending_payment' : 'new', by: ME.id, at: now() }] };
  DB.orders.unshift(o);
  if (payMethod === 'online') DB.payments.push({ id: uid('pay'), orderId: o.id, method: 'card', amount: o.total, status: 'pending', txn: null, idemKey: 'pay-' + idemKey, attempt: 1, createdAt: now() });
  else newOrderNotify(o);
  clearCart(); audit('order.create', 'order:' + o.id, { total: o.total }); saveDB(); return o;
};
function newOrderNotify(o) {
  const k = kitchenById(o.kitchenId);
  DB.users.filter((u) => u.kitchenId === k.id).forEach((u) => notify(u.id, tr('🔔 طلب جديد ' + o.ref, '🔔 New order ' + o.ref), money(o.total) + ' · ' + (o.payMethod === 'cod' ? tr('كاش', 'Cash') : tr('مدفوع', 'Paid')), '#/k/orders'));
}
/** payment gateway result. In demo mode the "gateway" page calls this; in cloud mode only the webhook can (service role). */
SVC.paymentResult = async (orderId, ok) => {
  const o = byId('orders', orderId); need(o, 'NF', 'الطلب مش موجود', 'Order not found');
  const p = DB.payments.filter((x) => x.orderId === o.id).pop();
  if (o.payStatus === 'paid') return o; // webhook can arrive twice → idempotent
  need(['pending_payment', 'payment_failed'].includes(o.status), 'STATE', 'حالة الطلب لا تسمح', 'Invalid order state');
  if (ok) {
    p.status = 'paid'; p.txn = 'SIM-' + Date.now().toString(36).toUpperCase(); o.payStatus = 'paid';
    move(o, 'new', 'system'); newOrderNotify(o);
  } else { p.status = 'failed'; o.payStatus = 'failed'; move(o, 'payment_failed', 'system'); }
  saveDB(); return o;
};
SVC.retryPayment = async (orderId) => {
  const o = byId('orders', orderId); need(o && o.customerId === ME.id && o.status === 'payment_failed', 'STATE', 'مينفعش', 'Not allowed');
  const n = DB.payments.filter((x) => x.orderId === o.id).length + 1;
  DB.payments.push({ id: uid('pay'), orderId: o.id, method: 'card', amount: o.total, status: 'pending', txn: null, idemKey: 'pay-' + o.idemKey + '-' + n, attempt: n, createdAt: now() });
  o.payStatus = 'pending'; move(o, 'pending_payment', 'customer'); saveDB(); return o;
};
SVC.switchToCash = async (orderId) => {
  const o = byId('orders', orderId); need(o && o.customerId === ME.id && ['payment_failed', 'pending_payment'].includes(o.status), 'STATE', 'مينفعش', 'Not allowed');
  o.payMethod = 'cod'; o.payStatus = 'cash_pending'; o.cashCollector = o.deliveryMode === 'platform' ? 'courier' : 'kitchen';
  DB.payments.filter((x) => x.orderId === o.id && x.status === 'pending').forEach((x) => { x.status = 'cancelled'; });
  if (o.status === 'payment_failed') move(o, 'pending_payment', 'customer');
  move(o, 'new', 'system');
  newOrderNotify(o); saveDB(); return o;
};

/* the single place an order changes state */
function move(o, to, actor, note) {
  const nm = (s) => (OS[s] ? tr(OS[s][1], OS[s][2]) : s);
  need(canMove(o, to, actor), 'TRANSITION', `مينفعش تغيير الحالة من «${nm(o.status)}» لـ «${nm(to)}»`, `Cannot move from "${nm(o.status)}" to "${nm(to)}"`);
  o.history.push({ from: o.status, to, by: ME && actor !== 'system' ? ME.id : 'system', at: now(), note: note || '' });
  o.status = to; o.updatedAt = now();
  const C = { accepted: ['المطبخ قبل طلبك 🎉', 'Kitchen accepted your order'], rejected: ['المطبخ اعتذر عن طلبك', 'Kitchen declined your order'], preparing: ['طلبك بيتجهز 👩‍🍳', 'Your order is being prepared'], ready: ['طلبك جاهز', 'Your order is ready'], courier_assigned: ['تم تعيين مندوب لطلبك', 'A courier was assigned'], picked_up: ['المندوب استلم طلبك', 'Courier picked up your order'], out_for_delivery: ['طلبك في الطريق 🛵', 'Your order is on the way'], delivered: ['تم تسليم طلبك، بالهنا والشفا', 'Delivered. Enjoy!'], cancelled: ['تم إلغاء طلبك', 'Your order was cancelled'], delivery_failed: ['تعذر تسليم طلبك', 'Delivery failed'] };
  if (C[to]) notify(o.customerId, tr(C[to][0], C[to][1]) + ' · ' + o.ref, note || '', '#/me/order/' + o.ref);
  audit('order.' + to, 'order:' + o.id, note ? { note } : null);
}
SVC.kitchenDecision = async (orderId, accept, data) => {
  const o = byId('orders', orderId); need(o && actorOf(o) === 'kitchen', 'FORBIDDEN', 'مش مسموح', 'Forbidden');
  if (accept) {
    const eta = clamp(+data.eta || 0, 5, 600); o.prepEta = eta; o.acceptedAt = now();
    if (data.deliveryMode && data.deliveryMode !== o.deliveryMode) need(false, 'DELIVERY', 'طريقة التوصيل اتحددت من العميل', 'Delivery mode was set by the customer');
    move(o, 'accepted', 'kitchen', tr(`وقت التجهيز المتوقع ${eta} دقيقة`, `Estimated prep ${eta} min`));
    if (o.deliveryMode === 'platform') openTask(o);
  } else {
    need(String(data.reason || '').trim(), 'REASON', 'اكتب سبب الرفض', 'Enter a reason');
    move(o, 'rejected', 'kitchen', data.reason); afterCancel(o, 'kitchen');
  }
  saveDB(); return o;
};
SVC.kitchenAdvance = async (orderId, to) => {
  const o = byId('orders', orderId); need(o && actorOf(o) === 'kitchen', 'FORBIDDEN', 'مش مسموح', 'Forbidden');
  if (to === 'out_for_delivery') need(o.deliveryMode === 'kitchen', 'MODE', 'الطلب ده توصيل المنصة', 'This order uses platform delivery');
  if (to === 'delivered') need(o.deliveryMode === 'kitchen', 'MODE', 'المندوب هو اللي يأكد التسليم', 'The courier confirms delivery');
  if (to === 'ready' && o.deliveryMode === 'platform') { move(o, 'ready', 'kitchen'); const t = activeTask(o); if (t && t.status === 'accepted') move(o, 'courier_assigned', 'system'); else if (!t) openTask(o); }
  else if (to === 'delivered') { move(o, 'delivered', 'kitchen'); settle(o); }
  else if (to === 'delivery_failed') { move(o, 'delivery_failed', 'kitchen'); notifyRole('admin', tr('تعذر تسليم ' + o.ref, 'Delivery failed ' + o.ref), '', '#/admin/orders'); }
  else move(o, to, 'kitchen');
  saveDB(); return o;
};
SVC.customerCancel = async (orderId, reason) => {
  const o = byId('orders', orderId); need(o && o.customerId === ME.id, 'FORBIDDEN', 'مش مسموح', 'Forbidden');
  need(['pending_payment', 'new', 'payment_failed'].includes(o.status), 'LATE', 'المطبخ بدأ في طلبك، كلم الدعم للإلغاء', 'The kitchen already started; contact support');
  move(o, 'cancelled', 'customer', reason || ''); afterCancel(o, 'customer'); saveDB(); return o;
};
SVC.adminCancel = async (orderId, reason, refundPct) => {
  need(ME && ME.role === 'admin', 'FORBIDDEN', 'للإدارة فقط', 'Admin only');
  const o = byId('orders', orderId); need(o, 'NF', 'مش موجود', 'Not found'); need(String(reason || '').trim(), 'REASON', 'اكتب السبب', 'Reason required');
  move(o, 'cancelled', 'admin', reason); afterCancel(o, 'admin', refundPct); saveDB(); return o;
};
function afterCancel(o, by, pct) {
  const t = activeTask(o); if (t) { t.status = 'cancelled'; t.history.push({ to: 'cancelled', at: now() }); if (t.courierId) notify(t.courierId, tr('اتلغت مهمة ' + o.ref, 'Task cancelled ' + o.ref), '', '#/c'); }
  if (o.payStatus === 'paid') { const amt = round2(o.total * (pct == null ? 100 : pct) / 100); if (amt > 0) requestRefund(o, amt, tr('إلغاء الطلب', 'Order cancelled')); }
  else if (o.payStatus === 'cash_pending' || o.payStatus === 'pending') o.payStatus = 'void';
  if (by !== 'kitchen') DB.users.filter((u) => u.kitchenId === o.kitchenId).forEach((u) => notify(u.id, tr('اتلغى الطلب ' + o.ref, 'Order cancelled ' + o.ref), '', '#/k/orders'));
}
function requestRefund(o, amount, reason, bearer) {
  const done = sum(DB.refunds.filter((r) => r.orderId === o.id && r.status !== 'failed'), (r) => r.amount);
  need(amount > 0 && amount <= o.total - done + 0.001, 'AMOUNT', 'المبلغ أكبر من المدفوع', 'Amount exceeds paid total');
  DB.refunds.push({ id: uid('rf'), ref: 'RF-' + o.ref.slice(3) + '-' + (DB.refunds.length + 1), orderId: o.id, amount: round2(amount), reason, bearer: bearer || 'none', status: 'pending', createdAt: now() });
  o.payStatus = 'refund_pending';
  notifyRole('finance', tr('استرداد مطلوب ' + o.ref, 'Refund requested ' + o.ref), money(amount), '#/admin/finance');
}
SVC.partialRefund = async (orderId, amount, reason, bearer) => {
  need(can('refunds'), 'FORBIDDEN', 'مش مسموح', 'Forbidden');
  const o = byId('orders', orderId); need(o && ['paid', 'partially_refunded', 'cash_collected'].includes(o.payStatus), 'STATE', 'الطلب مش مدفوع', 'Order not paid');
  requestRefund(o, +amount, reason, bearer); saveDB();
};
SVC.processRefund = async (refundId, ok) => {
  need(can('refunds'), 'FORBIDDEN', 'مش مسموح', 'Forbidden');
  const r = byId('refunds', refundId); need(r && r.status === 'pending', 'STATE', 'تم التنفيذ قبل كده', 'Already processed');
  const o = byId('orders', r.orderId);
  if (!ok) { r.status = 'failed'; r.processedAt = now(); notifyRole('admin', tr('فشل استرداد ' + o.ref, 'Refund failed ' + o.ref), '', '#/admin/finance'); saveDB(); return; }
  r.status = 'done'; r.processedAt = now(); r.txn = 'RFN-' + Date.now().toString(36).toUpperCase();
  const total = sum(DB.refunds.filter((x) => x.orderId === o.id && x.status === 'done'), (x) => x.amount);
  o.payStatus = total >= o.total - 0.001 ? 'refunded' : 'partially_refunded';
  if (o.status === 'delivered' || o.status === 'disputed') { // after settlement, someone carries the refund
    if (r.bearer === 'kitchen') ledger('kitchen', o.kitchenId, 'refund', -r.amount, o.id, r.reason);
    else ledger('platform', 'platform', 'refund', -r.amount, o.id, r.reason);
  }
  notify(o.customerId, tr('تم رد ' + money(r.amount) + ' لطلب ' + o.ref, 'Refunded ' + money(r.amount) + ' for ' + o.ref), tr('بيوصل لوسيلة الدفع خلال ٥–١٤ يوم عمل.', 'Reaches your card in 5–14 business days.'), '#/me/order/' + o.ref);
  audit('refund.done', 'refund:' + r.id, { amount: r.amount }); saveDB();
};
/** money movements when an order is delivered (see README: commission rules) */
function settle(o) {
  if (o.settled) return; o.settled = true; o.deliveredAt = now();
  ledger('kitchen', o.kitchenId, 'order_net', o.kitchenNet, o.id);
  ledger('platform', 'platform', 'commission', o.commission, o.id);
  if (o.deliveryMode === 'platform') { ledger('platform', 'platform', 'delivery_fee', o.deliveryFee - DB.settings.courierFeePerOrder, o.id); ledger('courier', o.courierId, 'courier_fee', DB.settings.courierFeePerOrder, o.id); }
  else ledger('kitchen', o.kitchenId, 'delivery_fee', o.deliveryFee, o.id);
  if (o.payMethod === 'cod') {
    o.payStatus = 'cash_collected'; o.cashCollectedAt = now();
    if (o.cashCollector === 'courier') ledger('courier', o.courierId, 'cash_collected', -o.total, o.id); else ledger('kitchen', o.kitchenId, 'cash_collected', -o.total, o.id);
  }
  DB.users.filter((u) => u.kitchenId === o.kitchenId).forEach((u) => notify(u.id, tr('تم تسليم ' + o.ref, 'Delivered ' + o.ref), money(o.kitchenNet) + tr(' صافي ليك', ' net to you'), '#/k/finance'));
}

/* --- delivery tasks (platform couriers) --- */
const activeTask = (o) => DB.tasks.find((t) => t.orderId === o.id && !['cancelled', 'reassigned', 'failed'].includes(t.status)) || null;
function openTask(o) {
  if (activeTask(o)) return;
  const t = { id: uid('t'), orderId: o.id, area: o.address.area, kitchenId: o.kitchenId, courierId: null, status: 'open', fee: DB.settings.courierFeePerOrder, createdAt: now(), history: [{ to: 'open', at: now() }] };
  DB.tasks.push(t);
  DB.users.filter((u) => u.role === 'courier' && u.status === 'active' && u.online && (u.areas || []).includes(o.address.area)).forEach((u) => notify(u.id, tr('مهمة توصيل جديدة', 'New delivery task'), areaName(o.address.area) + ' · ' + money(t.fee), '#/c'));
}
SVC.courierOnline = async (on) => { need(ME && ME.role === 'courier' && ME.status === 'active', 'FORBIDDEN', 'حسابك لسه قيد المراجعة', 'Your account is under review'); ME.online = !!on; saveDB(); };
SVC.acceptTask = async (taskId) => {
  need(ME && ME.role === 'courier' && ME.status === 'active' && ME.online, 'FORBIDDEN', 'لازم تكون متاح (Online)', 'Go online first');
  const t = byId('tasks', taskId); need(t && t.status === 'open', 'TAKEN', 'المهمة اتاخدت', 'Task already taken');
  need(DB.tasks.filter((x) => x.courierId === ME.id && ['accepted', 'picked'].includes(x.status)).length < 2, 'BUSY', 'عندك مهمتين شغالين', 'You already have 2 active tasks');
  need((ME.areas || []).includes(t.area), 'AREA', 'المهمة خارج مناطقك', 'Task outside your areas');
  const o = byId('orders', t.orderId);
  t.status = 'accepted'; t.courierId = ME.id; t.acceptedAt = now(); t.history.push({ to: 'accepted', by: ME.id, at: now() }); o.courierId = ME.id;
  if (o.status === 'ready') move(o, 'courier_assigned', 'system');
  notify(o.customerId, tr('المندوب ' + ME.name + ' هيوصّل طلبك', 'Courier ' + ME.name + ' will deliver your order'), '', '#/me/order/' + o.ref);
  DB.users.filter((u) => u.kitchenId === o.kitchenId).forEach((u) => notify(u.id, tr('مندوب في الطريق لاستلام ' + o.ref, 'Courier coming for ' + o.ref), ME.name, '#/k/orders'));
  saveDB(); return t;
};
SVC.courierStep = async (taskId, step, data) => {
  const t = byId('tasks', taskId); need(t && t.courierId === ME.id, 'FORBIDDEN', 'المهمة مش مسندة ليك', 'Not your task');
  const o = byId('orders', t.orderId);
  if (step === 'pickup') { need(t.status === 'accepted' && ['ready', 'courier_assigned'].includes(o.status), 'NOT_READY', 'الطلب لسه مش جاهز', 'Order not ready yet'); if (o.status === 'ready') move(o, 'courier_assigned', 'system'); move(o, 'picked_up', 'courier'); move(o, 'out_for_delivery', 'courier'); t.status = 'picked'; }
  else if (step === 'deliver') { need(t.status === 'picked', 'STATE', 'لازم تستلم الأول', 'Pick up first'); if (o.payMethod === 'cod') need(Math.abs(+data.cash - o.total) < 0.01, 'CASH', 'المبلغ المحصل لازم يساوي ' + money(o.total), 'Collected must equal ' + money(o.total)); move(o, 'delivered', 'courier'); t.status = 'delivered'; settle(o); }
  else if (step === 'fail') { need(t.status === 'picked', 'STATE', 'مينفعش', 'Not allowed'); need(String(data.reason || '').trim(), 'REASON', 'اكتب السبب', 'Reason required'); move(o, 'delivery_failed', 'courier', data.reason); t.status = 'failed'; notifyRole('admin', tr('تعذر تسليم ' + o.ref, 'Delivery failed ' + o.ref), data.reason, '#/admin/orders'); }
  else if (step === 'release') { need(t.status === 'accepted', 'STATE', 'مينفعش بعد الاستلام', 'Not after pickup'); releaseTask(t, o, data.reason || tr('المندوب اعتذر', 'Courier released')); }
  t.history.push({ to: t.status, by: ME.id, at: now(), note: (data && data.reason) || '' }); saveDB(); return t;
};
function releaseTask(t, o, reason) {
  t.status = 'reassigned'; t.history.push({ to: 'reassigned', at: now(), note: reason });
  o.courierId = null; if (o.status === 'courier_assigned') { o.history.push({ from: o.status, to: 'ready', by: 'system', at: now(), note: reason }); o.status = 'ready'; }
  DB.tasks.push({ id: uid('t'), orderId: o.id, area: o.address.area, kitchenId: o.kitchenId, courierId: null, status: 'open', fee: t.fee, createdAt: now(), previous: t.id, history: [{ to: 'open', at: now(), note: reason }] });
}
SVC.reassign = async (orderId, courierId) => {
  need(can('reassign'), 'FORBIDDEN', 'مش مسموح', 'Forbidden');
  const o = byId('orders', orderId); const t = activeTask(o); need(t && ['open', 'accepted'].includes(t.status), 'STATE', 'مينفعش بعد الاستلام', 'Not after pickup');
  if (t.courierId) releaseTask(t, o, tr('إعادة إسناد من الإدارة', 'Reassigned by admin'));
  if (courierId) { const nt = activeTask(o); const c = userById(courierId); nt.status = 'accepted'; nt.courierId = c.id; nt.acceptedAt = now(); nt.history.push({ to: 'accepted', by: ME.id, at: now(), note: 'admin' }); o.courierId = c.id; if (o.status === 'ready') move(o, 'courier_assigned', 'system'); notify(c.id, tr('اتسندتلك مهمة ' + o.ref, 'Task assigned ' + o.ref), '', '#/c'); }
  audit('order.reassign', 'order:' + o.id, { courierId }); saveDB();
};

/* --- menu --- */
function assertKitchen(kId) { need(ME && ((['chef', 'staff'].includes(ME.role) && ME.kitchenId === kId) || ME.role === 'admin'), 'FORBIDDEN', 'مش مسموح', 'Forbidden'); if (ME.role === 'staff') need((ME.perms || []).includes('menu'), 'FORBIDDEN', 'صلاحية المنيو مش متاحة ليك', 'No menu permission'); }
SVC.saveSection = async (kId, f) => { assertKitchen(kId); let s = f.id ? byId('sections', f.id) : null; if (s) s.name = { ar: f.ar, en: f.en || f.ar }; else { s = { id: uid('s'), kitchenId: kId, name: { ar: f.ar, en: f.en || f.ar }, sort: DB.sections.filter((x) => x.kitchenId === kId).length }; DB.sections.push(s); } saveDB(); return s; };
SVC.deleteSection = async (id) => { const s = byId('sections', id); assertKitchen(s.kitchenId); need(!DB.products.some((p) => p.sectionId === id), 'NOT_EMPTY', 'القسم فيه أصناف، انقلها أو امسحها الأول', 'Section has items'); DB.sections = DB.sections.filter((x) => x.id !== id); saveDB(); };
SVC.saveProduct = async (kId, f) => {
  assertKitchen(kId); const k = kitchenById(kId), plan = planById(k.planId);
  need(String(f.nameAr || '').trim(), 'REQ', 'اسم الصنف مطلوب', 'Name required'); need(+f.price > 0, 'PRICE', 'السعر لازم يكون أكبر من صفر', 'Price must be > 0');
  let p = f.id ? byId('products', f.id) : null;
  if (!p) need(DB.products.filter((x) => x.kitchenId === kId).length < (plan ? plan.maxProducts : 30), 'PLAN_LIMIT', 'وصلت للحد الأقصى للأصناف في باقتك', 'Plan product limit reached');
  const data = { sectionId: f.sectionId, name: { ar: f.nameAr, en: f.nameEn || f.nameAr }, desc: { ar: f.descAr || '', en: f.descEn || '' }, price: round2(+f.price), art: f.art || 'default', prepMin: +f.prepMin || k.prepMin, available: f.available !== false, dailyLimit: f.dailyLimit ? +f.dailyLimit : null, variants: f.variants || [], addons: f.addons || [] };
  if (f.img !== undefined) data.img = f.img;
  if (p) { if (p.price !== data.price) audit('product.price', 'product:' + p.id, { from: p.price, to: data.price }); Object.assign(p, data); }
  else { p = Object.assign({ id: uid('p'), kitchenId: kId, sort: 99 }, data); DB.products.push(p); }
  saveDB(); return p;
};
SVC.toggleProduct = async (id) => { const p = byId('products', id); assertKitchen(p.kitchenId); p.available = !p.available; saveDB(); return p; };
SVC.deleteProduct = async (id) => { const p = byId('products', id); assertKitchen(p.kitchenId); p.deleted = true; DB.products = DB.products.filter((x) => x.id !== id); audit('product.delete', 'product:' + id); saveDB(); };

/* --- kitchen profile / status / staff / subscription --- */
SVC.saveKitchen = async (kId, f) => {
  const k = kitchenById(kId); need(ME && ME.role === 'chef' && ME.kitchenId === kId, 'FORBIDDEN', 'لصاحب المطبخ فقط', 'Owner only');
  const a = areaById(f.area) || areaById(k.area);
  Object.assign(k, { name: { ar: f.nameAr || k.name.ar, en: f.nameEn || f.nameAr || k.name.en }, bio: { ar: f.bioAr || '', en: f.bioEn || '' }, area: a.id, gov: a.gov, lat: +f.lat || k.lat, lng: +f.lng || k.lng,
    open: f.open || k.open, close: f.close || k.close, minOrder: +f.minOrder || 0, prepMin: +f.prepMin || k.prepMin, selfDelivery: !!f.selfDelivery, platformDelivery: !!f.platformDelivery, deliveryFee: f.deliveryFee === '' || f.deliveryFee == null ? null : +f.deliveryFee,
    areasServed: [].concat(f.areasServed || []).filter(Boolean), cuisines: [].concat(f.cuisines || []).filter(Boolean), art: f.art || k.art, whatsapp: normPhone(f.whatsapp) || k.whatsapp });
  if (!k.areasServed.length) k.areasServed = [k.area];
  need(k.selfDelivery || k.platformDelivery, 'DELIVERY', 'اختار طريقة توصيل واحدة على الأقل', 'Pick at least one delivery method');
  if (f.cover !== undefined) k.cover = f.cover;
  saveDB(); return k;
};
SVC.setKitchenStatus = async (kId, st) => {
  const k = kitchenById(kId); need(ME && ['chef', 'staff'].includes(ME.role) && ME.kitchenId === kId, 'FORBIDDEN', 'مش مسموح', 'Forbidden');
  need(['active', 'busy', 'closed'].includes(st) && ['active', 'busy', 'closed'].includes(k.status), 'STATE', 'حالة المطبخ لا تسمح', 'Not allowed'); k.status = st; saveDB(); return k;
};
SVC.addStaff = async (kId, f) => {
  const k = kitchenById(kId); need(ME && ME.role === 'chef' && ME.kitchenId === kId, 'FORBIDDEN', 'لصاحب المطبخ فقط', 'Owner only');
  need(['growth', 'premium'].includes(k.planId), 'PLAN', 'حسابات الموظفين متاحة في Growth و Premium', 'Staff accounts need Growth or Premium');
  const phone = normPhone(f.phone); need(phone && !DB.users.some((u) => u.phone === phone), 'PHONE', 'رقم غير صحيح أو مسجل', 'Invalid or used phone');
  const username = String(f.username || '').toLowerCase(); need(/^[a-z0-9_.]{3,20}$/.test(username) && !DB.users.some((u) => u.username === username), 'USERNAME', 'اسم مستخدم غير متاح', 'Username unavailable');
  need(String(f.password || '').length >= 8, 'PW', 'كلمة المرور ٨ أحرف على الأقل', 'Min 8 characters');
  const u = { id: uid('u'), role: 'staff', name: f.name, username, phone, password: f.password, phoneVerified: true, status: 'active', kitchenId: kId, perms: [].concat(f.perms || ['orders']) };
  DB.users.push(u); audit('staff.add', 'kitchen:' + kId, { user: u.id }); saveDB(); return u;
};
SVC.removeStaff = async (userId) => { const u = userById(userId); need(u && u.role === 'staff' && ME.role === 'chef' && ME.kitchenId === u.kitchenId, 'FORBIDDEN', 'مش مسموح', 'Forbidden'); u.status = 'suspended'; u.kitchenId = null; saveDB(); };
SVC.subscribe = async (kId, planId) => {
  const k = kitchenById(kId); need(ME && ME.role === 'chef' && ME.kitchenId === kId, 'FORBIDDEN', 'لصاحب المطبخ فقط', 'Owner only');
  need(k.status !== 'pending' && k.status !== 'suspended', 'STATE', 'المطبخ لسه مش مفعّل', 'Kitchen not active yet');
  const p = planById(planId); need(p && p.active, 'PLAN', 'الباقة مش متاحة', 'Plan unavailable');
  const start = subValid(k) && k.planId === planId ? new Date(k.subEnd) : new Date(); const end = addDays(start, p.days);
  DB.subs.push({ id: uid('sub'), kitchenId: kId, planId, start: iso(start), end: iso(end), amount: p.price, status: 'active', paidAt: now(), txn: 'SIM-' + Date.now().toString(36).toUpperCase() });
  k.planId = planId; k.subEnd = iso(end); k.expiryWarned = false;
  ledger('platform', 'platform', 'subscription', p.price, null, L(k.name) + ' · ' + L(p.name));
  notify(ME.id, tr('تم تفعيل باقة ' + L(p.name), L(p.name) + ' activated'), tr('سارية لحد ', 'Valid until ') + fmtD(end), '#/k/subscription');
  audit('subscription', 'kitchen:' + kId, { planId, amount: p.price }); saveDB();
};
/** expiry reminders (cloud: pg_cron job daily) */
function subscriptionSweep() {
  DB.kitchens.forEach((k) => {
    if (!k.subEnd) return; const left = (new Date(k.subEnd) - Date.now()) / 864e5;
    if (left > 0 && left <= 5 && !k.expiryWarned) { k.expiryWarned = true; notify(k.ownerId, tr('اشتراكك بينتهي خلال ' + Math.ceil(left) + ' أيام', 'Subscription ends in ' + Math.ceil(left) + ' days'), tr('جدد علشان الطلبات ما تقفش.', 'Renew so orders keep coming.'), '#/k/subscription'); }
    if (left <= 0 && !k.expiredNotified) { k.expiredNotified = true; notify(k.ownerId, tr('انتهى اشتراكك', 'Subscription expired'), tr('مش هتستقبل طلبات جديدة لحد التجديد. الطلبات المقبولة هتكمل عادي.', 'No new orders until renewal. Accepted orders continue.'), '#/k/subscription'); }
  });
}

/* --- reviews + support --- */
SVC.review = async (orderId, rating, text) => {
  const o = byId('orders', orderId); need(o && o.customerId === ME.id && o.status === 'delivered', 'STATE', 'التقييم بعد التسليم بس', 'Review after delivery only');
  need(!DB.reviews.some((r) => r.orderId === o.id), 'DUP', 'قيّمت الطلب ده قبل كده', 'Already reviewed');
  need(Date.now() - new Date(o.deliveredAt || o.updatedAt) < DB.settings.reviewWindowDays * 864e5, 'LATE', 'فترة التقييم انتهت', 'Review window closed');
  rating = clamp(+rating | 0, 1, 5);
  DB.reviews.unshift({ id: uid('rv'), orderId: o.id, kitchenId: o.kitchenId, customerId: ME.id, customerName: ME.name.split(' ')[0] + ' ' + (ME.name.split(' ')[1] || '').slice(0, 1) + '.', rating, text: String(text || '').slice(0, 500), reply: '', at: now() });
  const k = kitchenById(o.kitchenId); const rs = DB.reviews.filter((r) => r.kitchenId === k.id);
  k.rating = round2(avg(rs.map((r) => r.rating))); k.ratingCount = Math.max(k.ratingCount, rs.length) + (k.ratingCount > rs.length ? 1 : 0);
  notify(k.ownerId, tr('تقييم جديد ' + rating + '★', 'New review ' + rating + '★'), text || '', '#/k/reviews'); saveDB();
};
SVC.replyReview = async (id, text) => { const r = byId('reviews', id); need(r && ME.kitchenId === r.kitchenId && ME.role === 'chef', 'FORBIDDEN', 'مش مسموح', 'Forbidden'); r.reply = String(text).slice(0, 400); saveDB(); };
const T_STATUS = { open: ['b-brand', 'مفتوحة', 'Open'], in_progress: ['b-info', 'قيد المعالجة', 'In progress'], waiting_customer: ['b-warn', 'في انتظار ردك', 'Waiting for customer'], resolved: ['b-ok', 'اتحلت', 'Resolved'], closed: ['', 'مقفولة', 'Closed'] };
const tBadge = (s) => { const x = T_STATUS[s] || ['', s, s]; return `<span class="badge ${x[0]}">${tr(x[1], x[2])}</span>`; };
const T_CAT = { quality: ['جودة الأكل', 'Food quality'], late: ['تأخير', 'Late delivery'], missing: ['صنف ناقص', 'Missing item'], payment: ['الدفع والاسترداد', 'Payment & refund'], courier: ['المندوب', 'Courier'], account: ['الحساب', 'Account'], other: ['أخرى', 'Other'] };
SVC.openTicket = async (f) => {
  need(ME, 'AUTH', 'سجل دخول', 'Sign in'); need(String(f.text || '').trim().length >= 5, 'REQ', 'اكتب تفاصيل المشكلة', 'Describe the issue');
  const o = f.orderId ? byId('orders', f.orderId) : null; if (o) need(o.customerId === ME.id || ME.kitchenId === o.kitchenId, 'FORBIDDEN', 'مش طلبك', 'Not your order');
  const t = { id: uid('tk'), ref: 'TK-' + (1001 + DB.tickets.length), userId: ME.id, orderId: o ? o.id : null, category: f.category || 'other', subject: f.subject || tr(T_CAT[f.category] ? T_CAT[f.category][0] : 'شكوى', 'Complaint'), status: 'open', assignee: null, createdAt: now(), messages: [{ by: ME.id, text: f.text, at: now() }], resolution: '' };
  DB.tickets.unshift(t); if (o && f.dispute && o.status === 'delivered') { o.history.push({ from: o.status, to: 'disputed', by: ME.id, at: now() }); o.status = 'disputed'; }
  notifyRole('support', tr('شكوى جديدة ' + t.ref, 'New ticket ' + t.ref), t.subject, '#/admin/support'); notifyRole('admin', tr('شكوى جديدة ' + t.ref, 'New ticket ' + t.ref), t.subject, '#/admin/support');
  saveDB(); return t;
};
SVC.ticketMessage = async (id, text, status, resolution) => {
  const t = byId('tickets', id); const staff = can('support');
  need(t && (t.userId === ME.id || staff), 'FORBIDDEN', 'مش مسموح', 'Forbidden');
  if (text) t.messages.push({ by: ME.id, text: String(text).slice(0, 1000), at: now() });
  if (staff) { if (!t.assignee) t.assignee = ME.id; if (status) t.status = status; else if (text && t.status === 'open') t.status = 'in_progress'; if (resolution) t.resolution = resolution; notify(t.userId, tr('رد على شكوتك ' + t.ref, 'Reply on ticket ' + t.ref), String(text || '').slice(0, 80), '#/me/support'); }
  else { if (t.status === 'waiting_customer' || t.status === 'resolved') t.status = 'in_progress'; }
  if (t.status === 'resolved' && t.orderId) { const o = byId('orders', t.orderId); if (o && o.status === 'disputed') { o.history.push({ from: 'disputed', to: 'delivered', by: ME.id, at: now(), note: t.resolution }); o.status = 'delivered'; } }
  saveDB(); return t;
};

/* --- admin --- */
SVC.reviewKitchen = async (kId, decision, note) => {
  need(ME && ME.role === 'admin', 'FORBIDDEN', 'للإدارة فقط', 'Admin only'); const k = kitchenById(kId);
  if (decision === 'approve') { k.status = 'active'; if (!subValid(k)) { k.subEnd = iso(addDays(new Date(), 14)); k.trial = true; } notify(k.ownerId, tr('🎉 تم اعتماد مطبخك', '🎉 Your kitchen is approved'), tr('معاك ١٤ يوم تجربة مجانية. ضيف المنيو وابدأ استقبل طلبات.', '14-day free trial. Add your menu and start.'), '#/k'); }
  else if (decision === 'reject') { k.status = 'rejected'; notify(k.ownerId, tr('طلب تسجيل المطبخ اترفض', 'Kitchen application rejected'), note || '', '#/k'); }
  else if (decision === 'suspend') { k.status = 'suspended'; notify(k.ownerId, tr('تم إيقاف المطبخ', 'Kitchen suspended'), note || '', '#/k'); }
  else if (decision === 'reactivate') { k.status = 'active'; notify(k.ownerId, tr('تم إعادة تفعيل المطبخ', 'Kitchen reactivated'), '', '#/k'); }
  audit('kitchen.' + decision, 'kitchen:' + kId, { note }); saveDB();
};
SVC.setKitchenCommission = async (kId, val) => { need(ME && ME.role === 'admin', 'FORBIDDEN', 'للإدارة فقط', 'Admin only'); const k = kitchenById(kId); const v = val === '' || val == null ? null : clamp(+val, 0, 50); audit('kitchen.commission', 'kitchen:' + kId, { from: k.commission, to: v }); k.commission = v; saveDB(); };
SVC.setUserStatus = async (userId, st) => { need(ME && ME.role === 'admin', 'FORBIDDEN', 'للإدارة فقط', 'Admin only'); const u = userById(userId); need(u.role !== 'admin', 'FORBIDDEN', 'مينفعش', 'Not allowed'); u.status = st; if (st !== 'active' && u.role === 'courier') u.online = false; audit('user.' + st, 'user:' + userId); if (u.role === 'courier' && st === 'active') notify(u.id, tr('تم تفعيل حسابك كمندوب', 'Courier account activated'), '', '#/c'); saveDB(); };
SVC.savePlan = async (f) => { need(ME && ME.role === 'admin', 'FORBIDDEN', 'للإدارة فقط', 'Admin only'); let p = f.id ? planById(f.id) : null; const d = { name: { ar: f.nameAr, en: f.nameEn || f.nameAr }, price: +f.price, days: +f.days || 30, maxProducts: +f.maxProducts || 30, features: { ar: f.featAr || '', en: f.featEn || '' }, active: f.active !== false }; if (p) Object.assign(p, d); else DB.plans.push(Object.assign({ id: uid('plan') }, d)); audit('plan.save', 'plan:' + (f.id || 'new'), d); saveDB(); };
SVC.saveSettings = async (f) => { need(ME && ME.role === 'admin', 'FORBIDDEN', 'للإدارة فقط', 'Admin only'); audit('settings', 'settings', f); Object.assign(DB.settings, f); saveDB(); };
SVC.saveAreaFee = async (areaId, fee) => { need(ME && ME.role === 'admin', 'FORBIDDEN', 'للإدارة فقط', 'Admin only'); const a = areaById(areaId); GOVS.forEach((g) => g.areas.forEach((x) => { if (x.id === areaId) x.fee = +fee; })); DB.govs = GOVS; audit('zone.fee', 'area:' + areaId, { from: a.fee, to: +fee }); saveDB(); };
SVC.recordPayout = async (party, partyId, amount, note) => {
  need(can('finance'), 'FORBIDDEN', 'مش مسموح', 'Forbidden'); amount = round2(+amount); need(amount, 'AMOUNT', 'اكتب المبلغ', 'Enter amount');
  const bal = balanceOf(party, partyId);
  if (amount > 0) need(amount <= bal + 0.001, 'TOO_MUCH', 'المبلغ أكبر من المستحق', 'More than the balance');
  // positive amount = platform pays the party (payout); negative = party pays the platform (cash handover)
  ledger(party, partyId, 'payout', -amount, null, note || (amount > 0 ? tr('تحويل من المنصة', 'Payout') : tr('توريد كاش للمنصة', 'Cash handover')));
  DB.ledger.filter((l) => l.party === party && l.partyId === partyId).forEach((l) => { l.settled = true; });
  const to = party === 'kitchen' ? kitchenById(partyId).ownerId : partyId; notify(to, tr('تسوية مالية', 'Settlement'), money(Math.abs(amount)), party === 'kitchen' ? '#/k/finance' : '#/c/earnings');
  audit('payout', party + ':' + partyId, { amount }); saveDB();
};
SVC.markRead = async () => { myNotifs().forEach((n) => { n.read = true; }); saveDB(); };
