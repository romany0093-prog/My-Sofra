
/* ---------- 8b. Courier PWA ---------- */
function cGate(fn) {
  if (ME.status === 'pending') return dash('c', '/c', tr('لوحة المندوب', 'Courier'), `<div class="card pad" style="max-width:600px">${empty('clock', tr('حسابك قيد المراجعة', 'Account under review'), tr('فريقنا هيتواصل معاك على واتساب لاستكمال الأوراق (البطاقة والرخصة). بعد التفعيل تقدر تبقى Online وتستلم مهام.', 'We will contact you on WhatsApp to complete your papers.'))}</div>`);
  if (ME.status === 'suspended') return dash('c', '/c', tr('لوحة المندوب', 'Courier'), `<div class="alert bad">${ic('ban')}<span>${tr('حسابك موقوف. كلم الدعم.', 'Account suspended.')}</span></div>`);
  return fn();
}
function taskCard(t, mine) {
  const o = byId('orders', t.orderId), k = kitchenById(o.kitchenId), c = userById(o.customerId) || { name: '' };
  const showCust = mine && t.status === 'picked';
  return `<div class="card ocard ${t.status === 'open' ? 'new' : ''}"><div class="row between"><b>${bdi(o.ref)}</b>${osBadge(o.status)}</div>
  <div class="row" style="align-items:flex-start">${ic('chef')}<div class="grow small"><b>${tr('استلام من', 'Pick up')}: ${esc(L(k.name))}</b><div class="muted">${esc(areaName(k.area))}</div>${mine ? `<div class="row" style="gap:6px;margin-top:4px"><a class="btn btn-ghost btn-xs" target="_blank" rel="noopener" href="${mapLink(k)}">${ic('map', 'sm')} ${tr('الاتجاهات', 'Directions')}</a><a class="btn btn-ghost btn-xs" href="tel:+${esc(k.phone)}">${ic('phone', 'sm')}</a></div>` : ''}</div></div>
  <div class="row" style="align-items:flex-start">${ic('pin')}<div class="grow small"><b>${tr('تسليم في', 'Deliver to')}: ${esc(areaName(o.address.area))}</b>${showCust ? `<div>${esc(c.name.split(' ')[0])} · ${addrLine(o.address)}</div><div class="row" style="gap:6px;margin-top:4px"><a class="btn btn-ghost btn-xs" target="_blank" rel="noopener" href="${mapLink(o.address)}">${ic('map', 'sm')} ${tr('الاتجاهات', 'Directions')}</a><a class="btn btn-ghost btn-xs" href="tel:+${esc(o.address.phone)}">${ic('phone', 'sm')} ${tr('اتصل', 'Call')}</a></div>` : `<div class="faint xs">${tr('العنوان الكامل بيظهر بعد الاستلام من المطبخ', 'Full address shown after pickup')}</div>`}</div></div>
  <div class="row between small"><span>${o.payMethod === 'cod' ? `💵 ${tr('حصّل', 'Collect')} <b>${money(o.total)}</b>` : '💳 ' + tr('مدفوع، متحصلش حاجة', 'Paid, collect nothing')}</span><b class="price">${tr('أجرك', 'You earn')} ${money(t.fee)}</b></div>
  <div class="row wr" style="gap:6px">${t.status === 'open' ? `<button class="btn btn-primary btn-block" data-a="c-accept" data-id="${t.id}">${tr('اقبل المهمة', 'Accept task')}</button>`
    : t.status === 'accepted' ? `<button class="btn btn-primary grow" data-a="c-pickup" data-id="${t.id}" ${['ready', 'courier_assigned'].includes(o.status) ? '' : 'disabled'}>${['ready', 'courier_assigned'].includes(o.status) ? tr('استلمت الطلب', 'Picked up') : tr('مستني المطبخ يجهز…', 'Waiting for kitchen…')}</button><button class="btn btn-ghost btn-sm" data-a="c-release" data-id="${t.id}">${tr('اعتذر', 'Release')}</button>`
    : t.status === 'picked' ? `<button class="btn btn-olive grow" data-a="c-deliver" data-id="${t.id}">${ic('check', 'sm')} ${tr('سلّمت الطلب', 'Delivered')}</button><button class="btn btn-ghost btn-sm" data-a="c-fail" data-id="${t.id}">${tr('تعذر التسليم', 'Failed')}</button>` : ''}</div></div>`;
}
function viewC() {
  cGate(() => {
    const mine = DB.tasks.filter((t) => t.courierId === ME.id && ['accepted', 'picked'].includes(t.status));
    const open = DB.tasks.filter((t) => t.status === 'open' && (ME.areas || []).includes(t.area));
    const todayDone = DB.tasks.filter((t) => t.courierId === ME.id && t.status === 'delivered' && dayKey(t.history.slice(-1)[0].at) === dayKey(new Date()));
    dash('c', '/c', tr('المهام', 'Tasks'), `<div class="card pad row between wr" style="margin-bottom:16px;${ME.online ? 'border-color:var(--ok);background:var(--ok-50)' : ''}"><div class="row">${ic('power')}<div><b>${ME.online ? tr('أنت متاح (Online)', 'You are online') : tr('أنت مش متاح (Offline)', 'You are offline')}</b><div class="faint xs">${tr('مناطقك:', 'Your areas:')} ${(ME.areas || []).map(areaName).join('، ')}</div></div></div><button class="btn ${ME.online ? 'btn-ghost' : 'btn-olive'}" data-a="c-online">${ME.online ? tr('اقفل', 'Go offline') : tr('ابدأ الشغل', 'Go online')}</button></div>
    <div class="grid g3" style="margin-bottom:16px">${kpi(tr('مهام النهارده', "Today's tasks"), todayDone.length, '', 'bike')}${kpi(tr('أرباح النهارده', "Today's earnings"), money(sum(todayDone, (t) => t.fee)), '', 'wallet')}${kpi(tr('رصيدك', 'Balance'), money(balanceOf('courier', ME.id)), balanceOf('courier', ME.id) < 0 ? tr('كاش لازم تورّده', 'cash to hand over') : '', 'money', balanceOf('courier', ME.id) < 0)}</div>
    <h3 style="margin-bottom:10px">${tr('مهامي الحالية', 'My active tasks')}</h3>${mine.length ? `<div class="grid g2" style="margin-bottom:22px">${mine.map((t) => taskCard(t, true)).join('')}</div>` : `<p class="muted small" style="margin-bottom:22px">${tr('مفيش مهام شغالة.', 'No active tasks.')}</p>`}
    <h3 style="margin-bottom:10px">${tr('مهام متاحة في مناطقك', 'Available in your areas')}</h3>${!ME.online ? `<div class="alert warn">${ic('power')}<span>${tr('اعمل Online علشان تشوف المهام وتقبلها.', 'Go online to see tasks.')}</span></div>` : open.length ? `<div class="grid g2">${open.map((t) => taskCard(t, false)).join('')}</div>` : empty('bike', tr('مفيش مهام دلوقتي', 'No tasks right now'), tr('هيوصلك إشعار أول ما مهمة تنزل.', "You'll be notified."))}`, `<button class="btn btn-ghost btn-sm" data-a="refresh">${ic('refund', 'sm')} ${tr('تحديث', 'Refresh')}</button>`);
  });
}
ACTIONS.refresh = () => route(true);
ACTIONS['c-online'] = (el) => act(el, () => SVC.courierOnline(!ME.online)).then(route);
ACTIONS['c-accept'] = (el) => act(el, () => SVC.acceptTask(el.dataset.id), tr('المهمة بقت بتاعتك', 'Task accepted')).then(route);
ACTIONS['c-pickup'] = async (el) => { if (await confirmDialog({ title: tr('استلمت الطلب؟', 'Picked up?'), text: tr('راجع عدد الأصناف مع المطبخ قبل ما تمشي.', 'Check the items with the kitchen.') })) act(null, () => SVC.courierStep(el.dataset.id, 'pickup'), tr('في الطريق للعميل', 'On the way')).then(route); };
ACTIONS['c-release'] = async (el) => { const r = await confirmDialog({ title: tr('تعتذر عن المهمة؟', 'Release task?'), text: tr('المهمة هترجع للمناديب التانيين.', 'It goes back to other couriers.'), input: true, inputLabel: tr('السبب', 'Reason'), required: true, danger: true }); if (r) act(null, () => SVC.courierStep(el.dataset.id, 'release', { reason: r })).then(route); };
ACTIONS['c-deliver'] = (el) => {
  const t = byId('tasks', el.dataset.id), o = byId('orders', t.orderId);
  const m = modal({ title: tr('تأكيد التسليم', 'Confirm delivery') + ' ' + o.ref, body: o.payMethod === 'cod' ? `<form id="cdf">${inp('cash', tr('المبلغ اللي حصلته فعلًا', 'Amount actually collected'), o.total, { type: 'number', hint: tr('المطلوب ', 'Due ') + money(o.total) })}</form>` : `<p>${tr('الطلب مدفوع أونلاين، متحصلش أي فلوس.', 'Paid online. Collect nothing.')}</p>`, foot: `<button class="btn btn-olive" id="cds">${tr('تم التسليم', 'Delivered')}</button>` });
  m.querySelector('#cds').onclick = (e) => act(e.currentTarget, () => SVC.courierStep(t.id, 'deliver', { cash: m.querySelector('#cdf') ? +formData(m.querySelector('#cdf')).cash : 0 }), tr('عاش! اتسجل التسليم', 'Delivery recorded')).then((r) => { if (r) { closeModal(); route(); } });
};
ACTIONS['c-fail'] = async (el) => { const r = await confirmDialog({ title: tr('تعذر التسليم', 'Delivery failed'), text: tr('الإدارة هتتواصل معاك وتحدد الخطوة الجاية.', 'Admin will follow up.'), input: true, inputLabel: tr('إيه اللي حصل؟ (العميل مردش، العنوان غلط…)', 'What happened?'), required: true, danger: true }); if (r) act(null, () => SVC.courierStep(el.dataset.id, 'fail', { reason: r })).then(route); };
function viewCHistory() {
  cGate(() => {
    const ts = DB.tasks.filter((t) => t.courierId === ME.id || (t.history || []).some((h) => h.by === ME.id)).slice().reverse();
    dash('c', '/c/history', tr('سجل المهام', 'Task history'), table(ts, [['ref', tr('الطلب', 'Order'), (t) => bdi((byId('orders', t.orderId) || {}).ref || '')], ['at', tr('التاريخ', 'Date'), (t) => fmtDT(t.createdAt)], ['k', tr('المطبخ', 'Kitchen'), (t) => esc(L((kitchenById(t.kitchenId) || { name: '' }).name))], ['area', tr('المنطقة', 'Area'), (t) => esc(areaName(t.area))], ['fee', tr('الأجر', 'Fee'), (t) => money(t.fee)], ['status', tr('الحالة', 'Status'), (t) => `<span class="badge ${t.status === 'delivered' ? 'b-ok' : ['failed', 'cancelled'].includes(t.status) ? 'b-bad' : ''}">${{ open: tr('متاحة', 'Open'), accepted: tr('مقبولة', 'Accepted'), picked: tr('اتستلمت', 'Picked'), delivered: tr('اتسلمت', 'Delivered'), failed: tr('تعذرت', 'Failed'), cancelled: tr('اتلغت', 'Cancelled'), reassigned: tr('اتحولت لمندوب تاني', 'Reassigned') }[t.status] || t.status}</span>`]], { icon: 'bike', emptyTitle: tr('لسه مفيش مهام', 'No tasks yet') }));
  });
}
function viewCEarnings() {
  cGate(() => {
    const L2 = DB.ledger.filter((l) => l.party === 'courier' && l.partyId === ME.id), bal = balanceOf('courier', ME.id);
    dash('c', '/c/earnings', tr('المستحقات', 'Earnings'), `<div class="grid g3" style="margin-bottom:16px">${kpi(tr('إجمالي الأجر', 'Total earned'), money(sum(L2.filter((l) => l.type === 'courier_fee'), (l) => l.amount)), '', 'wallet')}${kpi(tr('كاش محصّل', 'Cash collected'), money(-sum(L2.filter((l) => l.type === 'cash_collected'), (l) => l.amount)), '', 'money')}${kpi(tr('الرصيد', 'Balance'), money(bal), bal < 0 ? tr('عليك توريد للمنصة', 'You owe the platform') : tr('ليك عند المنصة', 'Platform owes you'), 'chart', true)}</div><div class="card"><div class="card-h"><h3>${tr('الحركات', 'Entries')}</h3></div>${ledgerTable(L2)}</div>`);
  });
}
function viewCProfile() {
  dash('c', '/c/profile', tr('بياناتي', 'Profile'), `<form id="cpf" class="card pad stack" style="max-width:640px">${inp('name', tr('الاسم', 'Name'), ME.name)}${sel('vehicle', tr('وسيلة التوصيل', 'Vehicle'), [['motorcycle', tr('موتوسيكل', 'Motorcycle')], ['bicycle', tr('عجلة', 'Bicycle')], ['car', tr('عربية', 'Car')]], ME.vehicle)}<div class="field"><label>${tr('مناطقي', 'My areas')}</label><div class="row wr" style="gap:6px">${GOVS.flatMap((g) => g.areas).map((a) => `<label class="chip"><input type="checkbox" name="areas" value="${a.id}" ${(ME.areas || []).includes(a.id) ? 'checked' : ''} style="accent-color:var(--brand)"> ${esc(L(a.name))}</label>`).join('')}</div></div><button class="btn btn-primary">${tr('احفظ', 'Save')}</button></form>`);
  $('#cpf').onsubmit = (e) => { e.preventDefault(); const d = validate(e.target, { name: { req: true }, areas: { req: true } }); if (d) act(e.target.querySelector('button'), async () => { ME.name = d.name; ME.vehicle = d.vehicle; ME.areas = [].concat(d.areas); if (CLOUD) await cloudRpc('courier_profile', { p_name: d.name, p_vehicle: d.vehicle, p_areas: ME.areas }); saveDB(); }, tr('اتحفظ', 'Saved')).then(route); };
}
