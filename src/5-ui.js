
/* ---------- 5. UI kit ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const UI = { tables: {}, menuOpen: false };
function toast(msg, kind) {
  const t = document.createElement('div'); t.className = 'toast ' + (kind || '');
  t.innerHTML = (kind === 'ok' ? ic('check') : kind === 'bad' ? ic('alert') : ic('info')) + '<span></span>'; t.lastChild.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), kind === 'bad' ? 5200 : 3400);
}
function closeModal() { $('#layer').innerHTML = ''; document.body.style.overflow = ''; }
function modal({ title, body, foot, wide, onOpen }) {
  $('#layer').innerHTML = `<div class="ov" data-a="ov"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-h"><h3>${title}</h3><button class="icon-btn" data-a="close" aria-label="${tr('إغلاق', 'Close')}">${ic('x')}</button></div><div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ''}</div></div>`;
  document.body.style.overflow = 'hidden';
  const m = $('#layer .modal');
  $('#layer .ov').addEventListener('click', (e) => { if (e.target.dataset.a === 'ov' || e.target.closest('[data-a=close]')) closeModal(); });
  const f = m.querySelector('input:not([type=hidden]),select,textarea'); if (f) setTimeout(() => f.focus(), 30);
  if (onOpen) onOpen(m); return m;
}
function confirmDialog({ title, text, ok, danger, input, inputLabel, required }) {
  return new Promise((res) => {
    const m = modal({ title, body: `<p class="muted">${text || ''}</p>${input ? `<div class="field" style="margin-top:12px"><label for="cd-in">${inputLabel || ''}</label><textarea class="textarea" id="cd-in" rows="3"></textarea><span class="err-msg">${tr('مطلوب', 'Required')}</span></div>` : ''}`,
      foot: `<button class="btn btn-ghost" data-a="no">${tr('رجوع', 'Back')}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-a="yes">${ok || tr('تأكيد', 'Confirm')}</button>` });
    m.querySelector('[data-a=no]').onclick = () => { closeModal(); res(null); };
    m.querySelector('[data-a=yes]').onclick = () => { const v = input ? $('#cd-in').value.trim() : true; if (input && required && !v) { $('#cd-in').parentNode.classList.add('err'); return; } closeModal(); res(v === '' ? ' ' : v); };
  });
}
function handleErr(e) { if (e instanceof AppError) console.warn(e.code, e.message); else console.error(e); toast(e && e.message ? e.message : tr('حصل خطأ، جرّب تاني', 'Something went wrong'), 'bad'); }
async function act(btn, fn, okMsg) {
  if (btn && btn.disabled) return; const old = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<span>…</span>'; }
  try { const r = await fn(); if (okMsg) toast(okMsg, 'ok'); return r; } catch (e) { handleErr(e); return undefined; } finally { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = old; } }
}
function formData(form) { const o = {}; new FormData(form).forEach((v, k) => { if (o[k] !== undefined) o[k] = [].concat(o[k], v); else o[k] = typeof v === 'string' ? v.trim() : v; }); return o; }
function setErr(form, name, msg) { const el = form.querySelector(`[name="${name}"]`); const f = el && el.closest('.field'); if (f) { f.classList.add('err'); const m = f.querySelector('.err-msg'); if (m) m.textContent = msg; } }
function clearErr(form) { $$('.field.err', form).forEach((f) => f.classList.remove('err')); }
function validate(form, spec) {
  clearErr(form); const d = formData(form); let ok = true;
  Object.entries(spec).forEach(([k, rule]) => {
    const v = d[k]; let msg = '';
    if (rule.req && (v == null || v === '' || (Array.isArray(v) && !v.length))) msg = tr('مطلوب', 'Required');
    else if (v && rule.phone && !normPhone(v)) msg = tr('رقم موبايل مصري غير صحيح', 'Invalid Egyptian mobile');
    else if (v && rule.min && String(v).length < rule.min) msg = tr(`على الأقل ${rule.min} أحرف`, `At least ${rule.min} characters`);
    else if (v && rule.num && !(+v >= (rule.gte || 0))) msg = tr('رقم غير صحيح', 'Invalid number');
    else if (rule.same && v !== d[rule.same]) msg = tr('مش متطابقة', "Doesn't match");
    else if (v && rule.re && !rule.re.test(v)) msg = rule.msg || tr('صيغة غير صحيحة', 'Invalid format');
    if (msg) { ok = false; setErr(form, k, msg); }
  });
  if (!ok) { const f = form.querySelector('.field.err input,.field.err select,.field.err textarea'); if (f) f.focus(); }
  return ok ? d : null;
}
const fld = (name, label, inner, o) => `<div class="field ${o && o.full ? 'full' : ''}">${label ? `<label for="f-${name}">${label}</label>` : ''}${inner}${o && o.hint ? `<span class="hint">${o.hint}</span>` : ''}<span class="err-msg"></span></div>`;
const inp = (name, label, val, o) => fld(name, label, `<input class="input" id="f-${name}" name="${name}" value="${esc(val == null ? '' : val)}" type="${(o && o.type) || 'text'}" ${o && o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${(o && o.attrs) || ''}>`, o);
const pwd = (name, label, o) => fld(name, label, `<div class="pw-wrap"><input class="input" id="f-${name}" name="${name}" type="password" autocomplete="${(o && o.ac) || 'current-password'}"><button type="button" class="pw-eye" data-a="eye" aria-label="${tr('إظهار', 'Show')}">${ic('eye')}</button></div>`, o);
const sel = (name, label, options, val, o) => fld(name, label, `<select class="select" id="f-${name}" name="${name}" ${(o && o.attrs) || ''}>${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`, o);
const txa = (name, label, val, o) => fld(name, label, `<textarea class="textarea" id="f-${name}" name="${name}" rows="${(o && o.rows) || 3}">${esc(val || '')}</textarea>`, o);
const chk = (name, label, on, val) => `<label class="check"><input type="checkbox" name="${name}" value="${esc(val == null ? '1' : val)}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
const areaOptions = (val, any) => (any ? `<option value="">${tr('كل المناطق', 'All areas')}</option>` : `<option value="">${tr('اختار المنطقة', 'Choose area')}</option>`) + GOVS.map((g) => `<optgroup label="${esc(L(g.name))}">${g.areas.map((a) => `<option value="${a.id}" ${a.id === val ? 'selected' : ''}>${esc(L(a.name))}</option>`).join('')}</optgroup>`).join('');
const areaSel = (name, label, val, o) => fld(name, label, `<select class="select" id="f-${name}" name="${name}">${areaOptions(val)}</select>`, o);
function readImage(file, max) {
  return new Promise((res, rej) => {
    if (!file || !/^image\/(png|jpe?g|webp)$/.test(file.type)) return rej(new AppError('IMG', tr('الصورة لازم PNG أو JPG أو WEBP', 'Image must be PNG/JPG/WEBP')));
    if (file.size > 8e6) return rej(new AppError('IMG', tr('الصورة أكبر من ٨ ميجا', 'Image over 8 MB')));
    const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const s = Math.min(1, (max || 900) / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = im.width * s; c.height = im.height * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.82)); }; im.onerror = rej; im.src = r.result; }; r.onerror = rej; r.readAsDataURL(file);
  });
}
function download(name, content, type) { const b = new Blob([content], { type: type || 'text/plain' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function toCSV(rows, cols) { const q = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s; }; return '﻿' + [cols.map((c) => q(c[1])).join(',')].concat(rows.map((r) => cols.map((c) => q(typeof c[2] === 'function' ? c[2](r) : r[c[0]])).join(','))).join('\n'); }
/** simple data table: cols = [[key, label, render?]] */
function table(rows, cols, o) {
  if (!rows.length) return empty((o && o.icon) || 'list', (o && o.emptyTitle) || tr('مفيش بيانات', 'Nothing here'), (o && o.emptyText) || '');
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map((c) => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${c[2] ? c[2](r) : esc(r[c[0]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function barChart(labels, values, fmt) {
  const mx = Math.max(1, ...values);
  return `<div class="bars">${labels.map((l, i) => `<div class="bar" title="${esc(l)}: ${esc(fmt ? fmt(values[i]) : values[i])}"><span class="num">${values[i] ? (fmt ? fmt(values[i]) : values[i]) : ''}</span><i style="height:${Math.round(values[i] / mx * 100)}%"></i><span>${esc(l)}</span></div>`).join('')}</div>`;
}
const kpi = (label, value, sub, icon, hl) => `<div class="card kpi ${hl ? 'hl' : ''}"><small>${ic(icon || 'chart', 'sm')}${label}</small><b class="num">${value}</b>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const empty = (icon, title, text, cta) => `<div class="empty"><div class="em-ic">${ic(icon, 'lg')}</div><h3>${title}</h3><p>${text || ''}</p>${cta ? `<div style="margin-top:14px">${cta}</div>` : ''}</div>`;
const kLogo = (k, cls) => `<span class="k-logo ${cls || ''}" style="background:radial-gradient(circle at 30% 25%,#fff3,transparent),${esc(/^#[0-9a-f]{6}$/i.test(k.color) ? k.color : '#B5482F')}" aria-hidden="true">${esc(DISH_EMOJI[k.art] || '🍽️')}</span>`;
const starInput = (name, val) => `<div class="row" role="radiogroup" data-name="${name}" style="gap:4px">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="icon-btn" data-a="star" data-v="${n}" aria-label="${n}" style="${n <= val ? 'color:var(--saffron);border-color:var(--saffron)' : ''}">${starIc.replace('<svg', '<svg width="20" height="20" style="fill:currentColor"')}</button>`).join('')}<input type="hidden" name="${name}" value="${val || ''}"></div>`;
const bdi = (s) => `<bdi dir="ltr">${esc(s)}</bdi>`;

/* ---------- layout ---------- */
function header() {
  const cnt = cartCount(), un = ME ? unreadCount() : 0, ad = ME && ME.role === 'customer' ? defaultAddress() : null;
  const home = !ME ? '#/' : ME.role === 'customer' ? '#/' : ME.role === 'courier' ? '#/c' : ['chef', 'staff'].includes(ME.role) ? '#/k' : '#/admin';
  const path = (location.hash || '#/').slice(1).split('?')[0];
  const navl = (h, t) => `<a href="#${h}" class="${path === h ? 'on' : ''}">${t}</a>`;
  const nav = !ME || ME.role === 'customer' ? navl('/', tr('الرئيسية', 'Home')) + navl('/search', tr('المطابخ', 'Kitchens')) + navl('/join', tr('انضم كشيف', 'Become a chef')) + navl('/page/how', tr('إزاي بتشتغل', 'How it works')) : '';
  return `${DEMO_MODE ? `<div class="demo-bar">${tr('وضع التجربة: البيانات محفوظة على جهازك بس، والدفع والواتساب محاكاة.', 'Demo mode: data stays on this device; payments and WhatsApp are simulated.')} <button class="btn-link btn" style="height:auto;font-size:13px" data-a="reset-demo">${tr('إعادة ضبط', 'Reset')}</button></div>` : ''}
  <header class="hdr"><div class="wrap"><a href="${home}" aria-label="My Sofra">${brandLogo()}</a><nav class="nav">${nav}</nav>
  <div class="hdr-end">
    ${ad ? `<button class="addr-pill hide-m" data-a="pick-addr">${ic('pin', 'sm')}<span>${esc(areaName(ad.area))} · ${esc(ad.street)}</span></button>` : ''}
    <button class="icon-btn" data-a="lang" aria-label="Language" title="${tr('English', 'العربية')}"><b style="font-size:13px">${LANG === 'ar' ? 'EN' : 'ع'}</b></button>
    ${!ME || ME.role === 'customer' ? `<a class="icon-btn" href="#/cart" aria-label="${tr('السلة', 'Cart')}">${ic('bag')}${cnt ? `<span class="dot">${cnt}</span>` : ''}</a>` : ''}
    ${ME ? `<a class="icon-btn" href="#/notifications" aria-label="${tr('الإشعارات', 'Notifications')}">${ic('bell')}${un ? `<span class="dot">${un}</span>` : ''}</a>
      <div style="position:relative"><button class="icon-btn" data-a="menu" aria-haspopup="true" aria-label="${tr('الحساب', 'Account')}" style="padding:0;border:0"><span class="av">${esc(initials(ME.name))}</span></button>${UI.menuOpen ? userMenu() : ''}</div>`
    : `<a class="btn btn-ghost btn-sm" href="#/login">${tr('دخول', 'Sign in')}</a><a class="btn btn-primary btn-sm hide-m" href="#/register">${tr('حساب جديد', 'Sign up')}</a>`}
  </div></div></header>`;
}
function userMenu() {
  const r = ME.role; const L2 = [];
  if (r === 'customer') L2.push(['#/me', 'bag', tr('طلباتي', 'My orders')], ['#/me/addresses', 'pin', tr('عناويني', 'Addresses')], ['#/me/support', 'ticket', tr('الدعم والشكاوى', 'Support')], ['#/me/profile', 'user', tr('حسابي', 'Profile')]);
  if (r === 'chef' || r === 'staff') L2.push(['#/k', 'chef', tr('لوحة المطبخ', 'Kitchen dashboard')]);
  if (r === 'courier') L2.push(['#/c', 'bike', tr('لوحة المندوب', 'Courier app')]);
  if (isStaffRole(r)) L2.push(['#/admin', 'grid', tr('لوحة الإدارة', 'Admin')]);
  return `<div class="menu-pop" role="menu"><div style="padding:10px 12px"><b>${esc(ME.name)}</b><div class="faint xs">${bdi(showPhone(ME.phone))} · ${roleName(r)}</div></div><hr class="sep" style="margin:4px 0">${L2.map(([h, i, t]) => `<a href="${h}" role="menuitem">${ic(i, 'sm')}${t}</a>`).join('')}<button data-a="logout" role="menuitem">${ic('logout', 'sm')}${tr('تسجيل الخروج', 'Sign out')}</button></div>`;
}
const roleName = (r) => ({ customer: tr('عميل', 'Customer'), chef: tr('صاحب مطبخ', 'Kitchen owner'), staff: tr('موظف مطبخ', 'Kitchen staff'), courier: tr('مندوب', 'Courier'), admin: tr('مدير', 'Admin'), finance: tr('مالية', 'Finance'), support: tr('دعم', 'Support') }[r] || r);
function footer() {
  return `<footer class="ftr"><div class="wrap"><div class="cols"><div>${brandLogo(true)}<p style="margin-top:12px;opacity:.8;max-width:300px">${tr('سفرتي بتجمعك بالشيفات المنزلية والمطابخ في منطقتك. أكل بيتي، بأسعار واضحة، وتوصيل لحد الباب.', 'My Sofra connects you with home chefs and kitchens nearby.')}</p></div>
  <div><h4>${tr('اكتشف', 'Discover')}</h4><ul><li><a href="#/search">${tr('كل المطابخ', 'All kitchens')}</a></li>${CUISINES.slice(0, 4).map((c) => `<li><a href="#/search?c=${c.id}">${esc(L(c.name))}</a></li>`).join('')}</ul></div>
  <div><h4>${tr('شاركنا', 'Partner')}</h4><ul><li><a href="#/join">${tr('سجّل مطبخك', 'Register your kitchen')}</a></li><li><a href="#/register/courier">${tr('اشتغل مندوب', 'Become a courier')}</a></li><li><a href="#/page/plans">${tr('الباقات والعمولة', 'Plans & commission')}</a></li></ul></div>
  <div><h4>${tr('المساعدة', 'Help')}</h4><ul><li><a href="#/page/how">${tr('إزاي بتشتغل', 'How it works')}</a></li><li><a href="#/page/terms">${tr('الشروط والأحكام', 'Terms')}</a></li><li><a href="#/page/privacy">${tr('الخصوصية', 'Privacy')}</a></li><li><a href="#/page/refunds">${tr('الإلغاء والاسترداد', 'Cancellation & refunds')}</a></li></ul></div></div>
  <hr style="border:0;border-top:1px solid #4a3d37;margin:24px 0 14px"><div class="row between wr small" style="opacity:.7"><span>© ${new Date().getFullYear()} My Sofra · ${tr('القاهرة، مصر', 'Cairo, Egypt')}</span><span>${tr('الأسعار بالجنيه المصري وشاملة الضريبة', 'Prices in EGP incl. VAT')}</span></div></div></footer>`;
}
function page(html, opts) { $('#app').innerHTML = header() + `<main id="main">${html}</main>` + (opts && opts.noFooter ? '' : footer()); window.scrollTo(0, 0); }
/** dashboards: side nav + main */
function dash(kind, active, title, body, actions) {
  const items = DASH_NAV[kind]().filter(Boolean);
  $('#app').innerHTML = header() + `<div class="dash"><aside class="side"><div class="who"><span class="av">${esc(initials(ME.name))}</span><div><b>${esc(ME.name)}</b><div class="faint xs">${kind === 'k' && myKitchen() ? esc(L(myKitchen().name)) : roleName(ME.role)}</div></div></div>${items.map(([h, i, t, c]) => `<a href="#${h}" class="${h === active ? 'on' : ''}">${ic(i, 'sm')}<span>${t}</span>${c ? `<span class="cnt">${c}</span>` : ''}</a>`).join('')}</aside>
  <main class="main" id="main"><div class="main-h"><h2>${title}</h2><div class="row wr">${actions || ''}</div></div>${body}</main></div>`;
  window.scrollTo(0, 0);
}
const DASH_NAV = {
  me: () => [['/me', 'bag', tr('طلباتي', 'My orders')], ['/me/addresses', 'pin', tr('عناويني', 'Addresses')], ['/me/support', 'ticket', tr('الدعم والشكاوى', 'Support')], ['/notifications', 'bell', tr('الإشعارات', 'Notifications'), unreadCount()], ['/me/profile', 'user', tr('حسابي', 'Profile')]],
  k: () => { const k = myKitchen(); const nNew = k ? DB.orders.filter((o) => o.kitchenId === k.id && o.status === 'new').length : 0; const owner = ME.role === 'chef'; const pm = (p) => owner || (ME.perms || []).includes(p);
    return [['/k', 'grid', tr('نظرة عامة', 'Overview')], pm('orders') && ['/k/orders', 'bag', tr('الطلبات', 'Orders'), nNew], pm('menu') && ['/k/menu', 'list', tr('المنيو', 'Menu')], owner && ['/k/finance', 'wallet', tr('الحسابات', 'Finance')], owner && ['/k/subscription', 'crown', tr('الاشتراك', 'Subscription')], owner && ['/k/reports', 'chart', tr('التقارير', 'Reports')], owner && ['/k/reviews', 'star', tr('التقييمات', 'Reviews')], owner && ['/k/staff', 'users', tr('الموظفين', 'Staff')], owner && ['/k/profile', 'cog', tr('بيانات المطبخ', 'Kitchen profile')], ['/k/support', 'ticket', tr('الدعم', 'Support')]]; },
  c: () => [['/c', 'bike', tr('المهام', 'Tasks')], ['/c/history', 'list', tr('سجل المهام', 'History')], ['/c/earnings', 'wallet', tr('المستحقات', 'Earnings')], ['/c/profile', 'user', tr('بياناتي', 'Profile')]],
  admin: () => { const pend = DB.kitchens.filter((k) => k.status === 'pending').length + DB.users.filter((u) => u.role === 'courier' && u.status === 'pending').length; const tk = DB.tickets.filter((t) => t.status === 'open').length; const rf = DB.refunds.filter((r) => r.status === 'pending').length;
    return [['/admin', 'grid', tr('نظرة عامة', 'Overview')], ['/admin/orders', 'bag', tr('الطلبات', 'Orders')], ME.role === 'admin' && ['/admin/kitchens', 'chef', tr('المطابخ', 'Kitchens'), pend], ['/admin/users', 'users', tr('المستخدمين', 'Users')], ['/admin/couriers', 'bike', tr('المندوبين', 'Couriers')], can('finance') && ['/admin/finance', 'wallet', tr('المالية', 'Finance'), rf], ME.role === 'admin' && ['/admin/plans', 'crown', tr('الباقات والعمولة', 'Plans & commission')], ME.role === 'admin' && ['/admin/zones', 'map', tr('مناطق التوصيل', 'Delivery zones')], can('support') && ['/admin/support', 'ticket', tr('الشكاوى', 'Support'), tk], can('reports') && ['/admin/reports', 'chart', tr('التقارير', 'Reports')], ME.role === 'admin' && ['/admin/audit', 'shield', tr('سجل التدقيق', 'Audit log')], ME.role === 'admin' && ['/admin/settings', 'cog', tr('الإعدادات', 'Settings')]]; }
};
function notifList() {
  const ns = myNotifs();
  return `<div class="card">${ns.length ? ns.slice(0, 80).map((n) => `<a class="notif ${n.read ? '' : 'unread'}" href="${esc(/^#\/[\w/\-.?=&]*$/.test(n.link) ? n.link : '#/')}"><span class="em-ic" style="width:38px;height:38px;border-radius:12px;flex:none">${ic('bell', 'sm')}</span><div class="grow"><b>${esc(n.title)}</b>${n.body ? `<div class="muted small">${esc(n.body)}</div>` : ''}<div class="faint xs">${ago(n.at)}</div></div></a>`).join('') : empty('bell', tr('مفيش إشعارات', 'No notifications'), '')}</div>`;
}
/** order line items, used by customer, kitchen, courier and admin views */
function orderItemsHTML(o) {
  return o.items.map((i) => `<div class="cart-line"><b class="num" style="min-width:28px">${i.qty}×</b><div class="grow"><div>${esc(L(i.name))}${i.variant ? ` <span class="faint small">(${esc(L(i.variant))})</span>` : ''}</div>${i.addons && i.addons.length ? `<div class="faint xs">+ ${i.addons.map((a) => esc(L(a.name))).join('، ')}</div>` : ''}${i.note ? `<div class="faint xs">📝 ${esc(i.note)}</div>` : ''}</div><span class="num">${money(i.lineTotal)}</span></div>`).join('')
    + `<div style="margin-top:10px"><div class="sum-row"><span class="muted">${tr('المنتجات', 'Items')}</span><span class="num">${money(o.subtotal)}</span></div><div class="sum-row"><span class="muted">${tr('التوصيل', 'Delivery')}</span><span class="num">${money(o.deliveryFee)}</span></div>${o.discount ? `<div class="sum-row"><span class="muted">${tr('خصم', 'Discount')}</span><span class="num">−${money(o.discount)}</span></div>` : ''}<div class="sum-row total"><span>${tr('الإجمالي', 'Total')}</span><span class="num">${money(o.total)}</span></div></div>`;
}
const addrLine = (a) => `${esc(govName(a.gov))}، ${esc(areaName(a.area))}، ${esc(a.street)}، ${tr('عمارة', 'Bldg')} ${esc(a.building)}، ${tr('الدور', 'Floor')} ${esc(a.floor)}، ${tr('شقة', 'Apt')} ${esc(a.apt)}${a.landmark ? ` <span class="faint">(${esc(a.landmark)})</span>` : ''}`;
const mapLink = (a) => (a && a.lat ? `https://www.google.com/maps/dir/?api=1&destination=${(+a.lat).toFixed(6)},${(+a.lng).toFixed(6)}` : '#');
const waLink = (p, text) => `https://wa.me/${encodeURIComponent(p)}${text ? '?text=' + encodeURIComponent(text) : ''}`;
