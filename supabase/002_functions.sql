-- My Sofra – server functions. The browser cannot write tables directly; it calls these.
-- Each function checks who is calling and the current state, mirroring src/4-store.js.

-- ---------- small helpers ----------
create or replace function public.err(code text, msg text) returns void language plpgsql as $$ begin raise exception '%: %', code, msg using errcode = 'P0001'; end $$;
create or replace function public.need(cond boolean, code text, msg text) returns void language plpgsql as $$ begin if not coalesce(cond, false) then perform public.err(code, msg); end if; end $$;
create or replace function public.setting(k text) returns jsonb language sql stable security definer set search_path = public as $$ select data -> k from settings where id = 1 $$;
create or replace function public.notify(p_to text, p_title text, p_body text, p_link text) returns void language sql security definer set search_path = public as $$
  insert into notifs ("to", title, body, link) select p_to, p_title, coalesce(p_body, ''), coalesce(p_link, '') where p_to is not null $$;
create or replace function public.notify_kitchen(p_kitchen text, p_title text, p_body text, p_link text) returns void language sql security definer set search_path = public as $$
  insert into notifs ("to", title, body, link) select id, p_title, coalesce(p_body, ''), p_link from profiles where kitchen_id = p_kitchen and status = 'active' $$;
create or replace function public.notify_role(p_role text, p_title text, p_body text, p_link text) returns void language sql security definer set search_path = public as $$
  insert into notifs ("to", title, body, link) select id, p_title, coalesce(p_body, ''), p_link from profiles where role in (p_role, 'admin') and status = 'active' $$;
create or replace function public.audit_log(p_action text, p_entity text, p_data jsonb) returns void language sql security definer set search_path = public as $$
  insert into audit (by, action, entity, data) values (coalesce(auth.uid()::text, 'system'), p_action, p_entity, p_data) $$;
create or replace function public.ledger_add(p_party text, p_party_id text, p_type text, p_amount numeric, p_order text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_amount, 0) = 0 then return; end if;
  insert into ledger (ref, party, party_id, type, amount, order_id, note)
  values ('LG-' || upper(to_hex(extract(epoch from clock_timestamp())::bigint)) || '-' || upper(substr(md5(random()::text), 1, 6)), p_party, p_party_id, p_type, round(p_amount, 2), p_order, coalesce(p_note, ''));
end $$;
create or replace function public.kitchen_rate(k public.kitchens) returns numeric language sql stable as $$ select coalesce(k.commission, (public.setting('commissionRate'))::numeric, 10) $$;
create or replace function public.sub_valid(k public.kitchens) returns boolean language sql stable as $$ select k.sub_end is not null and k.sub_end > now() $$;
create or replace function public.in_hours(k public.kitchens) returns boolean language plpgsql stable as $$
declare m int := extract(hour from now() at time zone 'Africa/Cairo') * 60 + extract(minute from now() at time zone 'Africa/Cairo');
        o int := split_part(k.open, ':', 1)::int * 60 + split_part(k.open, ':', 2)::int; c int := split_part(k.close, ':', 1)::int * 60 + split_part(k.close, ':', 2)::int;
begin return case when c > o then m >= o and m < c else m >= o or m < c end; end $$;
create or replace function public.kitchen_open(k public.kitchens) returns boolean language sql stable as $$ select k.status = 'active' and public.sub_valid(k) and public.in_hours(k) $$;
create or replace function public.norm_phone(p text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '\D', '', 'g');
begin
  if d like '0020%' then d := substr(d, 3); end if;
  if d like '01%' and length(d) = 11 then d := '2' || d; end if;
  if d like '1%' and length(d) = 10 then d := '20' || d; end if;
  if d ~ '^201[0125][0-9]{8}$' then return d; end if; return null;
end $$;

-- ---------- order state machine (same table as FLOW in src/4-store.js) ----------
create or replace function public.flow_ok(p_from text, p_to text, p_actor text) returns boolean language sql immutable as $$
  select (p_from, p_to, p_actor) in (
    ('pending_payment','new','system'), ('pending_payment','payment_failed','system'), ('pending_payment','cancelled','customer'), ('pending_payment','cancelled','system'), ('pending_payment','cancelled','admin'),
    ('payment_failed','pending_payment','customer'), ('payment_failed','cancelled','customer'), ('payment_failed','cancelled','system'),
    ('new','accepted','kitchen'), ('new','rejected','kitchen'), ('new','cancelled','customer'), ('new','cancelled','admin'),
    ('accepted','preparing','kitchen'), ('accepted','cancelled','admin'), ('accepted','cancelled','kitchen'),
    ('preparing','ready','kitchen'), ('preparing','cancelled','admin'),
    ('ready','courier_assigned','system'), ('ready','out_for_delivery','kitchen'), ('ready','cancelled','admin'),
    ('courier_assigned','picked_up','courier'), ('courier_assigned','ready','admin'), ('courier_assigned','ready','system'), ('courier_assigned','cancelled','admin'),
    ('picked_up','out_for_delivery','courier'),
    ('out_for_delivery','delivered','courier'), ('out_for_delivery','delivered','kitchen'), ('out_for_delivery','delivery_failed','courier'), ('out_for_delivery','delivery_failed','kitchen'),
    ('delivery_failed','out_for_delivery','admin'), ('delivery_failed','out_for_delivery','kitchen'), ('delivery_failed','cancelled','admin'),
    ('delivered','disputed','admin'), ('delivered','disputed','support'), ('disputed','delivered','admin'), ('disputed','delivered','support'))
$$;
create or replace function public.actor_of(o public.orders) returns text language sql stable as $$
  select case when auth.uid() is null then 'system'
    when o.customer_id = public.uid() then 'customer'
    when o.kitchen_id = public.my_kitchen() then 'kitchen'
    when o.courier_id = public.uid() and public.my_role() = 'courier' then 'courier'
    when public.my_role() = 'admin' then 'admin'
    when public.my_role() = 'support' then 'support' else 'none' end $$;
create or replace function public.order_msg(p_to text) returns text language sql immutable as $$
  select case p_to when 'accepted' then 'المطبخ قبل طلبك 🎉' when 'rejected' then 'المطبخ اعتذر عن طلبك' when 'preparing' then 'طلبك بيتجهز 👩‍🍳' when 'ready' then 'طلبك جاهز'
    when 'courier_assigned' then 'تم تعيين مندوب لطلبك' when 'picked_up' then 'المندوب استلم طلبك' when 'out_for_delivery' then 'طلبك في الطريق 🛵' when 'delivered' then 'تم تسليم طلبك، بالهنا والشفا'
    when 'cancelled' then 'تم إلغاء طلبك' when 'delivery_failed' then 'تعذر تسليم طلبك' else null end $$;
/** the single place an order changes state */
create or replace function public.move_order(p_id text, p_to text, p_actor text, p_note text default '') returns public.orders language plpgsql security definer set search_path = public as $$
declare o orders; m text;
begin
  select * into o from orders where id = p_id for update;
  perform need(o.id is not null, 'NF', 'الطلب مش موجود');
  perform need(flow_ok(o.status, p_to, p_actor), 'TRANSITION', format('مينفعش تغيير الحالة من %s لـ %s', o.status, p_to));
  update orders set status = p_to, updated_at = now(),
    history = history || jsonb_build_array(jsonb_build_object('from', o.status, 'to', p_to, 'by', case when p_actor = 'system' then 'system' else coalesce(uid(), 'system') end, 'at', now(), 'note', coalesce(p_note, '')))
  where id = p_id returning * into o;
  m := order_msg(p_to);
  if m is not null then perform notify(o.customer_id, m || ' · ' || o.ref, p_note, '#/me/order/' || o.ref); end if;
  perform audit_log('order.' || p_to, 'order:' || o.id, case when coalesce(p_note, '') <> '' then jsonb_build_object('note', p_note) else null end);
  return o;
end $$;

-- ---------- addresses & profile ----------
create or replace function public.save_address(f jsonb) returns public.addresses language plpgsql security definer set search_path = public as $$
declare a areas; r addresses; n int;
begin
  perform need(uid() is not null, 'AUTH', 'سجل دخول');
  select * into a from areas where id = f->>'area'; perform need(a.id is not null, 'AREA', 'اختار المنطقة');
  perform need(coalesce(f->>'street','') <> '' and coalesce(f->>'building','') <> '' and coalesce(f->>'floor','') <> '' and coalesce(f->>'apt','') <> '', 'REQ', 'كمّل بيانات العنوان');
  select count(*) into n from addresses where user_id = uid();
  if coalesce(f->>'id', '') <> '' then
    update addresses set label = coalesce(f->>'label','home'), name = f->>'name', phone = coalesce(norm_phone(f->>'phone'), phone), gov = a.gov, area = a.id, street = f->>'street', building = f->>'building', floor = f->>'floor', apt = f->>'apt', landmark = f->>'landmark',
      lat = coalesce(nullif(f->>'lat','')::float8, a.lat), lng = coalesce(nullif(f->>'lng','')::float8, a.lng) where id = f->>'id' and user_id = uid() returning * into r;
    perform need(r.id is not null, 'NF', 'العنوان مش موجود');
  else
    perform need(n < 10, 'LIMIT', 'حد أقصى ١٠ عناوين');
    insert into addresses (user_id, label, name, phone, gov, area, street, building, floor, apt, landmark, lat, lng, is_default)
    values (uid(), coalesce(f->>'label','home'), f->>'name', coalesce(norm_phone(f->>'phone'), (select phone from profiles where id = uid())), a.gov, a.id, f->>'street', f->>'building', f->>'floor', f->>'apt', f->>'landmark',
      coalesce(nullif(f->>'lat','')::float8, a.lat), coalesce(nullif(f->>'lng','')::float8, a.lng), n = 0) returning * into r;
  end if;
  if (f->>'isDefault')::boolean then update addresses set is_default = (id = r.id) where user_id = uid(); end if;
  return r;
end $$;
create or replace function public.delete_address(p_id text) returns void language plpgsql security definer set search_path = public as $$
declare was boolean;
begin
  delete from addresses where id = p_id and user_id = uid() returning is_default into was;
  if was then update addresses set is_default = true where id = (select id from addresses where user_id = uid() limit 1); end if;
end $$;
create or replace function public.set_default_address(p_id text) returns void language sql security definer set search_path = public as $$
  update addresses set is_default = (id = p_id) where user_id = public.uid() $$;
create or replace function public.update_profile(p_name text, p_email text) returns void language plpgsql security definer set search_path = public as $$
begin perform need(length(trim(p_name)) >= 3, 'REQ', 'الاسم قصير'); update profiles set name = trim(p_name), email = nullif(trim(coalesce(p_email,'')), '') where id = uid(); end $$;
create or replace function public.courier_profile(p_name text, p_vehicle text, p_areas text[]) returns void language plpgsql security definer set search_path = public as $$
begin perform need(my_role() = 'courier' or exists (select 1 from profiles where id = uid() and role = 'courier'), 'FORBIDDEN', 'للمناديب'); update profiles set name = p_name, vehicle = p_vehicle, areas = p_areas where id = uid(); end $$;
create or replace function public.courier_online(p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin perform need(my_role() = 'courier', 'FORBIDDEN', 'حسابك لسه قيد المراجعة'); update profiles set online = p_on where id = uid(); end $$;
create or replace function public.mark_read() returns void language sql security definer set search_path = public as $$ update notifs set read = true where "to" = public.uid() and not read $$;

-- ---------- checkout ----------
-- p_items: [{productId, variantId, addons:[ids], qty, note, unitSeen}]
create or replace function public.place_order(p_kitchen text, p_items jsonb, p_address text, p_pay text, p_delivery text, p_notes text, p_idem text) returns public.orders language plpgsql security definer set search_path = public as $$
declare me profiles; k kitchens; ad addresses; ar areas; o orders; it jsonb; p products; v jsonb; a jsonb; unit numeric; qty int; items jsonb := '[]'::jsonb; sub numeric := 0; fee numeric; rate numeric; changed text[] := '{}'; addons jsonb; dup orders;
begin
  select * into me from profiles where id = uid();
  perform need(me.role = 'customer' and me.status = 'active', 'AUTH', 'سجل دخول كعميل');
  perform need(me.phone_verified, 'PHONE_UNVERIFIED', 'أكّد رقم موبايلك الأول');
  select * into dup from orders where customer_id = me.id and idem_key = p_idem; if dup.id is not null then return dup; end if;
  select * into k from kitchens where id = p_kitchen for share; perform need(k.id is not null, 'NF', 'المطبخ مش موجود');
  perform need(kitchen_open(k), 'K_CLOSED', 'المطبخ مش بيستقبل طلبات دلوقتي');
  select * into ad from addresses where id = p_address and user_id = me.id; perform need(ad.id is not null, 'ADDR', 'اختار عنوان التوصيل');
  perform need(ad.area = k.area or ad.area = any(k.areas_served), 'AREA', 'المطبخ مش بيوصّل لمنطقتك');
  select * into ar from areas where id = ad.area;
  if p_delivery = 'platform' then perform need(k.platform_delivery, 'DELIVERY', 'طريقة التوصيل مش متاحة'); fee := ar.fee;
  elsif p_delivery = 'kitchen' then perform need(k.self_delivery, 'DELIVERY', 'طريقة التوصيل مش متاحة'); fee := coalesce(k.delivery_fee, 20);
  else perform err('DELIVERY', 'طريقة التوصيل مش متاحة'); end if;
  perform need(p_pay in ('online','cod'), 'PAY', 'اختار طريقة الدفع');
  perform need(jsonb_array_length(coalesce(p_items, '[]')) between 1 and 40, 'EMPTY', 'السلة فاضية');
  for it in select * from jsonb_array_elements(p_items) loop
    select * into p from products where id = it->>'productId' and kitchen_id = k.id; perform need(p.id is not null, 'NF', 'صنف مش موجود');
    perform need(p.available, 'UNAVAILABLE', format('«%s» مش متاح دلوقتي', p.name->>'ar'));
    unit := p.price; v := null; addons := '[]'::jsonb;
    if coalesce(it->>'variantId','') <> '' then select x into v from jsonb_array_elements(p.variants) x where x->>'id' = it->>'variantId'; perform need(v is not null, 'NF', 'حجم غير موجود'); unit := unit + (v->>'delta')::numeric; end if;
    for a in select x from jsonb_array_elements(p.addons) x where x->>'id' in (select jsonb_array_elements_text(coalesce(it->'addons', '[]'))) loop
      unit := unit + (a->>'price')::numeric; addons := addons || jsonb_build_array(jsonb_build_object('name', a->'name', 'price', (a->>'price')::numeric)); end loop;
    if unit <> coalesce((it->>'unitSeen')::numeric, unit) then changed := changed || (p.name->>'ar'); end if;
    qty := greatest(1, least(50, coalesce((it->>'qty')::int, 1)));
    items := items || jsonb_build_array(jsonb_build_object('productId', p.id, 'name', p.name, 'desc', p."desc", 'unit', unit, 'qty', qty, 'variant', v->'name', 'addons', addons, 'note', left(coalesce(it->>'note', ''), 120), 'lineTotal', unit * qty));
    sub := sub + unit * qty;
  end loop;
  perform need(cardinality(changed) = 0, 'PRICE_CHANGED', 'السعر اتغير لـ: ' || array_to_string(changed, '، ') || '. راجع السلة.');
  perform need(sub >= coalesce(k.min_order, 0), 'MIN', 'الحد الأدنى للطلب ' || k.min_order || ' ج.م');
  rate := kitchen_rate(k);
  insert into orders (ref, customer_id, kitchen_id, address, items, subtotal, delivery_fee, total, commission_rate, commission, kitchen_net, pay_method, pay_status, status, delivery_mode, notes, idem_key, cash_collector, history)
  values ('MS-' || (1040 + (select count(*) from orders))::text || upper(substr(md5(random()::text), 1, 2)), me.id, k.id, to_jsonb(ad), items, sub, fee, sub + fee, rate, round(sub * rate / 100, 2), sub - round(sub * rate / 100, 2),
    p_pay, case when p_pay = 'online' then 'pending' else 'cash_pending' end, case when p_pay = 'online' then 'pending_payment' else 'new' end, p_delivery, left(coalesce(p_notes, ''), 300), p_idem,
    case when p_pay = 'cod' then case when p_delivery = 'platform' then 'courier' else 'kitchen' end end,
    jsonb_build_array(jsonb_build_object('from', null, 'to', case when p_pay = 'online' then 'pending_payment' else 'new' end, 'by', me.id, 'at', now())))
  returning * into o;
  if p_pay = 'online' then insert into payments (order_id, method, amount, status, idem_key, attempt) values (o.id, 'card', o.total, 'pending', 'pay-' || p_idem, 1);
  else perform notify_kitchen(k.id, '🔔 طلب جديد ' || o.ref, o.total || ' ج.م · كاش', '#/k/orders'); end if;
  perform audit_log('order.create', 'order:' || o.id, jsonb_build_object('total', o.total));
  return o;
end $$;

-- payment confirmation: from the gateway webhook (service role) or, in simulated mode, from the customer
create or replace function public.confirm_payment(p_order text, p_ok boolean, p_txn text, p_amount numeric, p_event text) returns public.orders language plpgsql security definer set search_path = public as $$
declare o orders; pay payments;
begin
  if p_event is not null then
    insert into payment_events (event_id) values (p_event) on conflict do nothing;
    if not found then select * into o from orders where id = p_order; return o; end if;  -- duplicate webhook
  end if;
  select * into o from orders where id = p_order for update; perform need(o.id is not null, 'NOT_FOUND', 'الطلب مش موجود');
  if o.pay_status = 'paid' then return o; end if;
  perform need(o.status in ('pending_payment','payment_failed'), 'STATE', 'حالة الطلب لا تسمح');
  select * into pay from payments where order_id = o.id order by attempt desc limit 1;
  if p_ok then
    perform need(p_amount is null or abs(p_amount - o.total) < 0.01, 'AMOUNT_MISMATCH', 'المبلغ غير مطابق');
    update payments set status = 'paid', txn = coalesce(p_txn, 'SIM-' || upper(to_hex(extract(epoch from now())::bigint))) where id = pay.id;
    update orders set pay_status = 'paid' where id = o.id;
    o := move_order(o.id, 'new', 'system');
    perform notify_kitchen(o.kitchen_id, '🔔 طلب جديد ' || o.ref, o.total || ' ج.م · مدفوع', '#/k/orders');
  else
    update payments set status = 'failed' where id = pay.id; update orders set pay_status = 'failed' where id = o.id;
    o := move_order(o.id, 'payment_failed', 'system');
  end if;
  return o;
end $$;
revoke execute on function public.confirm_payment(text, boolean, text, numeric, text) from anon, authenticated;
create or replace function public.simulate_payment(p_order text, p_ok boolean) returns public.orders language plpgsql security definer set search_path = public as $$
begin
  perform need(setting('paymentMode') #>> '{}' = 'simulated', 'GATEWAY_ONLY', 'الدفع بيتأكد من البوابة بس');
  perform need(exists (select 1 from orders where id = p_order and customer_id = uid()), 'FORBIDDEN', 'مش طلبك');
  return confirm_payment(p_order, p_ok, null, null, null);
end $$;
create or replace function public.retry_payment(p_order text) returns public.orders language plpgsql security definer set search_path = public as $$
declare o orders; n int;
begin
  select * into o from orders where id = p_order and customer_id = uid() for update; perform need(o.status = 'payment_failed', 'STATE', 'مينفعش');
  select count(*) + 1 into n from payments where order_id = o.id;
  insert into payments (order_id, method, amount, status, idem_key, attempt) values (o.id, 'card', o.total, 'pending', 'pay-' || o.idem_key || '-' || n, n);
  update orders set pay_status = 'pending' where id = o.id;
  return move_order(o.id, 'pending_payment', 'customer');
end $$;
create or replace function public.switch_to_cash(p_order text) returns public.orders language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order and customer_id = uid() for update; perform need(o.status in ('payment_failed','pending_payment'), 'STATE', 'مينفعش');
  update payments set status = 'cancelled' where order_id = o.id and status = 'pending';
  update orders set pay_method = 'cod', pay_status = 'cash_pending', cash_collector = case when delivery_mode = 'platform' then 'courier' else 'kitchen' end where id = o.id;
  if o.status = 'payment_failed' then perform move_order(o.id, 'pending_payment', 'customer'); end if;
  o := move_order(o.id, 'new', 'system');
  perform notify_kitchen(o.kitchen_id, '🔔 طلب جديد ' || o.ref, o.total || ' ج.م · كاش', '#/k/orders');
  return o;
end $$;

-- ---------- cancellations & refunds ----------
create or replace function public.request_refund(p_order text, p_amount numeric, p_reason text, p_bearer text) returns void language plpgsql security definer set search_path = public as $$
declare o orders; done numeric;
begin
  select * into o from orders where id = p_order;
  select coalesce(sum(amount), 0) into done from refunds where order_id = o.id and status <> 'failed';
  perform need(p_amount > 0 and p_amount <= o.total - done + 0.001, 'AMOUNT', 'المبلغ أكبر من المدفوع');
  insert into refunds (ref, order_id, amount, reason, bearer) values ('RF-' || substr(o.ref, 4) || '-' || ((select count(*) from refunds) + 1), o.id, round(p_amount, 2), p_reason, coalesce(p_bearer, 'none'));
  update orders set pay_status = 'refund_pending' where id = o.id;
  perform notify_role('finance', 'استرداد مطلوب ' || o.ref, p_amount || ' ج.م', '#/admin/finance');
end $$;
revoke execute on function public.request_refund(text, numeric, text, text) from anon, authenticated;
create or replace function public.after_cancel(p_order text, p_by text, p_pct numeric) returns void language plpgsql security definer set search_path = public as $$
declare o orders; t tasks;
begin
  select * into o from orders where id = p_order;
  select * into t from tasks where order_id = o.id and status in ('open','accepted','picked');
  if t.id is not null then update tasks set status = 'cancelled', history = history || jsonb_build_array(jsonb_build_object('to','cancelled','at',now())) where id = t.id; perform notify(t.courier_id, 'اتلغت مهمة ' || o.ref, '', '#/c'); end if;
  if o.pay_status = 'paid' then if round(o.total * coalesce(p_pct, 100) / 100, 2) > 0 then perform request_refund(o.id, round(o.total * coalesce(p_pct, 100) / 100, 2), 'إلغاء الطلب', 'none'); end if;
  elsif o.pay_status in ('cash_pending','pending') then update orders set pay_status = 'void' where id = o.id; end if;
  if p_by <> 'kitchen' then perform notify_kitchen(o.kitchen_id, 'اتلغى الطلب ' || o.ref, '', '#/k/orders'); end if;
end $$;
revoke execute on function public.after_cancel(text, text, numeric) from anon, authenticated;
create or replace function public.customer_cancel(p_order text, p_reason text) returns public.orders language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order and customer_id = uid(); perform need(o.id is not null, 'FORBIDDEN', 'مش مسموح');
  perform need(o.status in ('pending_payment','new','payment_failed'), 'LATE', 'المطبخ بدأ في طلبك، كلم الدعم للإلغاء');
  o := move_order(o.id, 'cancelled', 'customer', p_reason); perform after_cancel(o.id, 'customer', null); return o;
end $$;
create or replace function public.admin_cancel(p_order text, p_reason text, p_pct numeric) returns public.orders language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  perform need(is_admin(), 'FORBIDDEN', 'للإدارة فقط'); perform need(coalesce(trim(p_reason), '') <> '', 'REASON', 'اكتب السبب');
  o := move_order(p_order, 'cancelled', 'admin', p_reason); perform after_cancel(o.id, 'admin', p_pct); return o;
end $$;
create or replace function public.partial_refund(p_order text, p_amount numeric, p_reason text, p_bearer text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform need(my_role() in ('admin','finance'), 'FORBIDDEN', 'مش مسموح');
  perform need(exists (select 1 from orders where id = p_order and pay_status in ('paid','partially_refunded','cash_collected')), 'STATE', 'الطلب مش مدفوع');
  perform request_refund(p_order, p_amount, p_reason, p_bearer);
end $$;
create or replace function public.process_refund(p_refund text, p_ok boolean) returns void language plpgsql security definer set search_path = public as $$
declare r refunds; o orders; total numeric;
begin
  perform need(my_role() in ('admin','finance'), 'FORBIDDEN', 'مش مسموح');
  select * into r from refunds where id = p_refund for update; perform need(r.status = 'pending', 'STATE', 'تم التنفيذ قبل كده');
  select * into o from orders where id = r.order_id;
  if not p_ok then update refunds set status = 'failed', processed_at = now() where id = r.id; perform notify_role('admin', 'فشل استرداد ' || o.ref, '', '#/admin/finance'); return; end if;
  update refunds set status = 'done', processed_at = now(), txn = 'RFN-' || upper(to_hex(extract(epoch from now())::bigint)) where id = r.id;
  select coalesce(sum(amount), 0) into total from refunds where order_id = o.id and status = 'done';
  update orders set pay_status = case when total >= o.total - 0.001 then 'refunded' else 'partially_refunded' end where id = o.id;
  if o.status in ('delivered','disputed') then
    if r.bearer = 'kitchen' then perform ledger_add('kitchen', o.kitchen_id, 'refund', -r.amount, o.id, r.reason); else perform ledger_add('platform', 'platform', 'refund', -r.amount, o.id, r.reason); end if;
  end if;
  perform notify(o.customer_id, 'تم رد ' || r.amount || ' ج.م لطلب ' || o.ref, 'بيوصل لوسيلة الدفع خلال ٥–١٤ يوم عمل.', '#/me/order/' || o.ref);
  perform audit_log('refund.done', 'refund:' || r.id, jsonb_build_object('amount', r.amount));
end $$;

-- ---------- settlement on delivery ----------
create or replace function public.settle_order(p_order text) returns void language plpgsql security definer set search_path = public as $$
declare o orders; cfee numeric := coalesce((setting('courierFeePerOrder'))::numeric, 20);
begin
  select * into o from orders where id = p_order for update; if o.settled then return; end if;
  update orders set settled = true, delivered_at = now() where id = o.id;
  perform ledger_add('kitchen', o.kitchen_id, 'order_net', o.kitchen_net, o.id, null);
  perform ledger_add('platform', 'platform', 'commission', o.commission, o.id, null);
  if o.delivery_mode = 'platform' then perform ledger_add('platform', 'platform', 'delivery_fee', o.delivery_fee - cfee, o.id, null); perform ledger_add('courier', o.courier_id, 'courier_fee', cfee, o.id, null);
  else perform ledger_add('kitchen', o.kitchen_id, 'delivery_fee', o.delivery_fee, o.id, null); end if;
  if o.pay_method = 'cod' then
    update orders set pay_status = 'cash_collected', cash_collected_at = now() where id = o.id;
    if o.cash_collector = 'courier' then perform ledger_add('courier', o.courier_id, 'cash_collected', -o.total, o.id, null); else perform ledger_add('kitchen', o.kitchen_id, 'cash_collected', -o.total, o.id, null); end if;
  end if;
  perform notify_kitchen(o.kitchen_id, 'تم تسليم ' || o.ref, o.kitchen_net || ' ج.م صافي ليك', '#/k/finance');
end $$;
revoke execute on function public.settle_order(text) from anon, authenticated;

-- ---------- kitchen actions ----------
create or replace function public.open_task(p_order text) returns void language plpgsql security definer set search_path = public as $$
declare o orders; cfee numeric := coalesce((setting('courierFeePerOrder'))::numeric, 20);
begin
  select * into o from orders where id = p_order;
  if exists (select 1 from tasks where order_id = o.id and status in ('open','accepted','picked')) then return; end if;
  insert into tasks (order_id, area, kitchen_id, fee, history) values (o.id, o.address->>'area', o.kitchen_id, cfee, jsonb_build_array(jsonb_build_object('to','open','at',now())));
  insert into notifs ("to", title, body, link) select id, 'مهمة توصيل جديدة', cfee || ' ج.م', '#/c' from profiles where role = 'courier' and status = 'active' and online and (o.address->>'area') = any(areas);
end $$;
revoke execute on function public.open_task(text) from anon, authenticated;
create or replace function public.kitchen_decision(p_order text, p_accept boolean, p_eta int, p_reason text) returns public.orders language plpgsql security definer set search_path = public as $$
declare o orders; e int := greatest(5, least(600, coalesce(p_eta, 30)));
begin
  select * into o from orders where id = p_order; perform need(o.id is not null and actor_of(o) = 'kitchen', 'FORBIDDEN', 'مش مسموح');
  if p_accept then
    update orders set prep_eta = e, accepted_at = now() where id = o.id;
    o := move_order(o.id, 'accepted', 'kitchen', 'وقت التجهيز المتوقع ' || e || ' دقيقة');
    if o.delivery_mode = 'platform' then perform open_task(o.id); end if;
  else
    perform need(coalesce(trim(p_reason), '') <> '', 'REASON', 'اكتب سبب الرفض');
    o := move_order(o.id, 'rejected', 'kitchen', p_reason); perform after_cancel(o.id, 'kitchen', null);
  end if;
  return o;
end $$;
create or replace function public.kitchen_advance(p_order text, p_to text) returns public.orders language plpgsql security definer set search_path = public as $$
declare o orders; t tasks;
begin
  select * into o from orders where id = p_order; perform need(o.id is not null and actor_of(o) = 'kitchen', 'FORBIDDEN', 'مش مسموح');
  if p_to in ('out_for_delivery','delivered','delivery_failed') then perform need(o.delivery_mode = 'kitchen', 'MODE', 'الطلب ده توصيل المنصة'); end if;
  o := move_order(o.id, p_to, 'kitchen');
  if p_to = 'ready' and o.delivery_mode = 'platform' then
    select * into t from tasks where order_id = o.id and status in ('open','accepted','picked');
    if t.status = 'accepted' then o := move_order(o.id, 'courier_assigned', 'system'); elsif t.id is null then perform open_task(o.id); end if;
  elsif p_to = 'delivered' then perform settle_order(o.id);
  elsif p_to = 'delivery_failed' then perform notify_role('admin', 'تعذر تسليم ' || o.ref, '', '#/admin/orders'); end if;
  select * into o from orders where id = p_order; return o;
end $$;
create or replace function public.set_kitchen_status(p_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform need(p_status in ('active','busy','closed'), 'STATE', 'حالة غير صحيحة');
  update kitchens set status = p_status where id = my_kitchen() and status in ('active','busy','closed');
  perform need(found, 'STATE', 'حالة المطبخ لا تسمح');
end $$;
create or replace function public.assert_menu(p_kitchen text) returns void language plpgsql stable security definer set search_path = public as $$
begin
  perform need(is_admin() or (my_kitchen() = p_kitchen and (my_role() = 'chef' or exists (select 1 from profiles where id = uid() and 'menu' = any(perms)))), 'FORBIDDEN', 'مش مسموح');
end $$;
create or replace function public.save_section(p_id text, p_ar text, p_en text) returns public.sections language plpgsql security definer set search_path = public as $$
declare s sections; k text := my_kitchen();
begin
  perform assert_menu(k); perform need(coalesce(trim(p_ar), '') <> '', 'REQ', 'الاسم مطلوب');
  if coalesce(p_id, '') <> '' then update sections set name = jsonb_build_object('ar', p_ar, 'en', coalesce(nullif(p_en, ''), p_ar)) where id = p_id and kitchen_id = k returning * into s;
  else insert into sections (kitchen_id, name, sort) values (k, jsonb_build_object('ar', p_ar, 'en', coalesce(nullif(p_en, ''), p_ar)), (select count(*) from sections where kitchen_id = k)) returning * into s; end if;
  return s;
end $$;
create or replace function public.delete_section(p_id text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform assert_menu(my_kitchen()); perform need(not exists (select 1 from products where section_id = p_id), 'NOT_EMPTY', 'القسم فيه أصناف');
  delete from sections where id = p_id and kitchen_id = my_kitchen();
end $$;
create or replace function public.save_product(f jsonb) returns public.products language plpgsql security definer set search_path = public as $$
declare k kitchens; p products; maxp int;
begin
  select * into k from kitchens where id = my_kitchen(); perform assert_menu(k.id);
  perform need(coalesce(f->>'nameAr', '') <> '', 'REQ', 'اسم الصنف مطلوب'); perform need(coalesce((f->>'price')::numeric, 0) > 0, 'PRICE', 'السعر لازم يكون أكبر من صفر');
  perform need(exists (select 1 from sections where id = f->>'sectionId' and kitchen_id = k.id), 'NF', 'القسم مش موجود');
  perform need(f->>'img' is null or f->>'img' = '' or f->>'img' ~ '^(data:image/(png|jpe?g|webp);base64,|https://[a-z0-9.-]+\.supabase\.co/)', 'IMG', 'صورة غير صالحة');
  if coalesce(f->>'id', '') = '' then
    select max_products into maxp from plans where id = k.plan_id;
    perform need((select count(*) from products where kitchen_id = k.id) < coalesce(maxp, 30), 'PLAN_LIMIT', 'وصلت للحد الأقصى للأصناف في باقتك');
    insert into products (kitchen_id, section_id, name, "desc", price, art, img, variants, addons, available, prep_min, daily_limit)
    values (k.id, f->>'sectionId', jsonb_build_object('ar', f->>'nameAr', 'en', coalesce(nullif(f->>'nameEn', ''), f->>'nameAr')), jsonb_build_object('ar', coalesce(f->>'descAr', ''), 'en', coalesce(f->>'descEn', '')),
      round((f->>'price')::numeric, 2), coalesce(f->>'art', 'default'), nullif(f->>'img', ''), coalesce(f->'variants', '[]'), coalesce(f->'addons', '[]'), coalesce((f->>'available')::boolean, true), coalesce(nullif(f->>'prepMin', '')::int, k.prep_min), nullif(f->>'dailyLimit', '')::int)
    returning * into p;
  else
    select * into p from products where id = f->>'id' and kitchen_id = k.id; perform need(p.id is not null, 'NF', 'الصنف مش موجود');
    if p.price <> round((f->>'price')::numeric, 2) then perform audit_log('product.price', 'product:' || p.id, jsonb_build_object('from', p.price, 'to', f->>'price')); end if;
    update products set section_id = f->>'sectionId', name = jsonb_build_object('ar', f->>'nameAr', 'en', coalesce(nullif(f->>'nameEn', ''), f->>'nameAr')), "desc" = jsonb_build_object('ar', coalesce(f->>'descAr', ''), 'en', coalesce(f->>'descEn', '')),
      price = round((f->>'price')::numeric, 2), art = coalesce(f->>'art', art), img = case when f ? 'img' then nullif(f->>'img', '') else img end, variants = coalesce(f->'variants', '[]'), addons = coalesce(f->'addons', '[]'),
      available = coalesce((f->>'available')::boolean, true), prep_min = coalesce(nullif(f->>'prepMin', '')::int, prep_min), daily_limit = nullif(f->>'dailyLimit', '')::int
    where id = p.id returning * into p;
  end if;
  return p;
end $$;
create or replace function public.toggle_product(p_id text) returns void language plpgsql security definer set search_path = public as $$
begin perform assert_menu(my_kitchen()); update products set available = not available where id = p_id and kitchen_id = my_kitchen(); end $$;
create or replace function public.delete_product(p_id text) returns void language plpgsql security definer set search_path = public as $$
begin perform assert_menu(my_kitchen()); delete from products where id = p_id and kitchen_id = my_kitchen(); perform audit_log('product.delete', 'product:' || p_id, null); end $$;
create or replace function public.save_kitchen(f jsonb) returns public.kitchens language plpgsql security definer set search_path = public as $$
declare k kitchens; a areas;
begin
  perform need(my_role() = 'chef', 'FORBIDDEN', 'لصاحب المطبخ فقط'); select * into k from kitchens where id = my_kitchen();
  select * into a from areas where id = coalesce(f->>'area', k.area);
  perform need(coalesce((f->>'selfDelivery')::boolean, false) or coalesce((f->>'platformDelivery')::boolean, false), 'DELIVERY', 'اختار طريقة توصيل واحدة على الأقل');
  perform need(coalesce(f->>'open', k.open) ~ '^\d{2}:\d{2}$' and coalesce(f->>'close', k.close) ~ '^\d{2}:\d{2}$', 'TIME', 'وقت غير صحيح');
  perform need(f->>'cover' is null or f->>'cover' = '' or f->>'cover' ~ '^(data:image/(png|jpe?g|webp);base64,|https://[a-z0-9.-]+\.supabase\.co/)', 'IMG', 'صورة غير صالحة');
  update kitchens set name = jsonb_build_object('ar', coalesce(f->>'nameAr', name->>'ar'), 'en', coalesce(nullif(f->>'nameEn', ''), f->>'nameAr', name->>'en')), bio = jsonb_build_object('ar', coalesce(f->>'bioAr', ''), 'en', coalesce(f->>'bioEn', '')),
    area = a.id, gov = a.gov, lat = coalesce(nullif(f->>'lat', '')::float8, lat), lng = coalesce(nullif(f->>'lng', '')::float8, lng), open = coalesce(f->>'open', open), close = coalesce(f->>'close', close),
    min_order = coalesce(nullif(f->>'minOrder', '')::numeric, 0), prep_min = coalesce(nullif(f->>'prepMin', '')::int, prep_min), self_delivery = coalesce((f->>'selfDelivery')::boolean, false), platform_delivery = coalesce((f->>'platformDelivery')::boolean, false),
    delivery_fee = nullif(f->>'deliveryFee', '')::numeric, areas_served = coalesce((select array_agg(x) from jsonb_array_elements_text(f->'areasServed') x where x in (select id from areas)), array[a.id]),
    cuisines = coalesce((select array_agg(x) from jsonb_array_elements_text(f->'cuisines') x), '{}'), art = coalesce(f->>'art', art), whatsapp = coalesce(norm_phone(f->>'whatsapp'), whatsapp),
    cover = case when f ? 'cover' and f->>'cover' is not null then nullif(f->>'cover', '') else cover end
  where id = k.id returning * into k;
  return k;
end $$;
create or replace function public.subscribe(p_plan text) returns void language plpgsql security definer set search_path = public as $$
declare k kitchens; p plans; s timestamptz; e timestamptz;
begin
  perform need(my_role() = 'chef', 'FORBIDDEN', 'لصاحب المطبخ فقط'); select * into k from kitchens where id = my_kitchen() for update;
  perform need(k.status not in ('pending','suspended','rejected'), 'STATE', 'المطبخ لسه مش مفعّل');
  perform need(setting('paymentMode') #>> '{}' = 'simulated', 'GATEWAY_ONLY', 'الدفع بيتم من صفحة البوابة');
  select * into p from plans where id = p_plan and active; perform need(p.id is not null, 'PLAN', 'الباقة مش متاحة');
  s := case when sub_valid(k) and k.plan_id = p.id then k.sub_end else now() end; e := s + make_interval(days => p.days);
  insert into subs (kitchen_id, plan_id, start, "end", amount, paid_at, txn) values (k.id, p.id, s, e, p.price, now(), 'SIM-' || upper(to_hex(extract(epoch from now())::bigint)));
  update kitchens set plan_id = p.id, sub_end = e, trial = false, expiry_warned = false, expired_notified = false where id = k.id;
  perform ledger_add('platform', 'platform', 'subscription', p.price, null, (k.name->>'ar') || ' · ' || (p.name->>'ar'));
  perform notify(uid(), 'تم تفعيل باقة ' || (p.name->>'ar'), 'سارية لحد ' || to_char(e at time zone 'Africa/Cairo', 'YYYY-MM-DD'), '#/k/subscription');
end $$;
create or replace function public.remove_staff(p_user text) returns void language plpgsql security definer set search_path = public as $$
begin perform need(my_role() = 'chef', 'FORBIDDEN', 'مش مسموح'); update profiles set status = 'suspended', kitchen_id = null where id = p_user and role = 'staff' and kitchen_id = my_kitchen(); end $$;
create or replace function public.reply_review(p_id text, p_text text) returns void language plpgsql security definer set search_path = public as $$
begin perform need(my_role() = 'chef', 'FORBIDDEN', 'مش مسموح'); update reviews set reply = left(p_text, 400) where id = p_id and kitchen_id = my_kitchen(); end $$;

-- ---------- courier ----------
create or replace function public.accept_task(p_task text) returns public.tasks language plpgsql security definer set search_path = public as $$
declare me profiles; t tasks; o orders;
begin
  select * into me from profiles where id = uid(); perform need(me.role = 'courier' and me.status = 'active' and me.online, 'FORBIDDEN', 'لازم تكون متاح (Online)');
  select * into t from tasks where id = p_task for update; perform need(t.status = 'open', 'TAKEN', 'المهمة اتاخدت');
  perform need(t.area = any(me.areas), 'AREA', 'المهمة خارج مناطقك');
  perform need((select count(*) from tasks where courier_id = me.id and status in ('accepted','picked')) < 2, 'BUSY', 'عندك مهمتين شغالين');
  update tasks set status = 'accepted', courier_id = me.id, accepted_at = now(), history = history || jsonb_build_array(jsonb_build_object('to','accepted','by',me.id,'at',now())) where id = t.id returning * into t;
  update orders set courier_id = me.id where id = t.order_id returning * into o;
  if o.status = 'ready' then perform move_order(o.id, 'courier_assigned', 'system'); end if;
  perform notify(o.customer_id, 'المندوب ' || me.name || ' هيوصّل طلبك', '', '#/me/order/' || o.ref);
  perform notify_kitchen(o.kitchen_id, 'مندوب في الطريق لاستلام ' || o.ref, me.name, '#/k/orders');
  return t;
end $$;
create or replace function public.release_task(p_task text, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare t tasks; o orders;
begin
  select * into t from tasks where id = p_task for update; select * into o from orders where id = t.order_id for update;
  update tasks set status = 'reassigned', history = history || jsonb_build_array(jsonb_build_object('to','reassigned','at',now(),'note',p_reason)) where id = t.id;
  update orders set courier_id = null where id = o.id;
  if o.status = 'courier_assigned' then perform move_order(o.id, 'ready', 'system', p_reason); end if;
  insert into tasks (order_id, area, kitchen_id, fee, previous, history) values (o.id, t.area, t.kitchen_id, t.fee, t.id, jsonb_build_array(jsonb_build_object('to','open','at',now(),'note',p_reason)));
end $$;
revoke execute on function public.release_task(text, text) from anon, authenticated;
create or replace function public.courier_step(p_task text, p_step text, p_cash numeric, p_reason text) returns public.tasks language plpgsql security definer set search_path = public as $$
declare t tasks; o orders;
begin
  select * into t from tasks where id = p_task for update; perform need(t.courier_id = uid() and my_role() = 'courier', 'FORBIDDEN', 'المهمة مش مسندة ليك');
  select * into o from orders where id = t.order_id;
  if p_step = 'pickup' then
    perform need(t.status = 'accepted' and o.status in ('ready','courier_assigned'), 'NOT_READY', 'الطلب لسه مش جاهز');
    if o.status = 'ready' then perform move_order(o.id, 'courier_assigned', 'system'); end if;
    perform move_order(o.id, 'picked_up', 'courier'); perform move_order(o.id, 'out_for_delivery', 'courier'); update tasks set status = 'picked' where id = t.id;
  elsif p_step = 'deliver' then
    perform need(t.status = 'picked', 'STATE', 'لازم تستلم الأول');
    if o.pay_method = 'cod' then perform need(abs(coalesce(p_cash, -1) - o.total) < 0.01, 'CASH', 'المبلغ المحصل لازم يساوي ' || o.total || ' ج.م'); end if;
    perform move_order(o.id, 'delivered', 'courier'); update tasks set status = 'delivered' where id = t.id; perform settle_order(o.id);
  elsif p_step = 'fail' then
    perform need(t.status = 'picked', 'STATE', 'مينفعش'); perform need(coalesce(trim(p_reason), '') <> '', 'REASON', 'اكتب السبب');
    perform move_order(o.id, 'delivery_failed', 'courier', p_reason); update tasks set status = 'failed' where id = t.id; perform notify_role('admin', 'تعذر تسليم ' || o.ref, p_reason, '#/admin/orders');
  elsif p_step = 'release' then
    perform need(t.status = 'accepted', 'STATE', 'مينفعش بعد الاستلام'); perform release_task(t.id, coalesce(p_reason, 'المندوب اعتذر'));
  else perform err('STEP', 'خطوة غير معروفة'); end if;
  update tasks set history = history || jsonb_build_array(jsonb_build_object('to', p_step, 'by', uid(), 'at', now(), 'note', coalesce(p_reason, ''))) where id = t.id returning * into t;
  return t;
end $$;

-- ---------- reviews & support ----------
create or replace function public.review_order(p_order text, p_rating int, p_text text) returns void language plpgsql security definer set search_path = public as $$
declare o orders; me profiles; r int := greatest(1, least(5, p_rating));
begin
  select * into o from orders where id = p_order and customer_id = uid(); perform need(o.status = 'delivered', 'STATE', 'التقييم بعد التسليم بس');
  perform need(not exists (select 1 from reviews where order_id = o.id), 'DUP', 'قيّمت الطلب ده قبل كده');
  perform need(coalesce(o.delivered_at, o.updated_at) > now() - make_interval(days => coalesce((setting('reviewWindowDays'))::int, 7)), 'LATE', 'فترة التقييم انتهت');
  select * into me from profiles where id = uid();
  insert into reviews (order_id, kitchen_id, customer_id, customer_name, rating, text) values (o.id, o.kitchen_id, me.id, split_part(me.name, ' ', 1) || ' ' || left(split_part(me.name, ' ', 2), 1) || '.', r, left(coalesce(p_text, ''), 500));
  update kitchens set rating = round((rating * rating_count + r)::numeric / (rating_count + 1), 2), rating_count = rating_count + 1 where id = o.kitchen_id;
  perform notify_kitchen(o.kitchen_id, 'تقييم جديد ' || r || '★', p_text, '#/k/reviews');
end $$;
create or replace function public.open_ticket(p_order text, p_category text, p_text text, p_dispute boolean) returns public.tickets language plpgsql security definer set search_path = public as $$
declare o orders; t tickets;
begin
  perform need(uid() is not null, 'AUTH', 'سجل دخول'); perform need(length(trim(coalesce(p_text, ''))) >= 5, 'REQ', 'اكتب تفاصيل المشكلة');
  if p_order is not null then select * into o from orders where id = p_order; perform need(o.customer_id = uid() or o.kitchen_id = my_kitchen(), 'FORBIDDEN', 'مش طلبك'); end if;
  insert into tickets (ref, user_id, order_id, category, subject, messages) values ('TK-' || (1001 + (select count(*) from tickets)), uid(), o.id, coalesce(p_category, 'other'),
    case p_category when 'quality' then 'جودة الأكل' when 'late' then 'تأخير' when 'missing' then 'صنف ناقص' when 'payment' then 'الدفع والاسترداد' when 'courier' then 'المندوب' when 'account' then 'الحساب' else 'شكوى' end,
    jsonb_build_array(jsonb_build_object('by', uid(), 'text', left(p_text, 1000), 'at', now()))) returning * into t;
  if o.id is not null and p_dispute and o.status = 'delivered' then perform move_order(o.id, 'disputed', 'admin'); end if;
  perform notify_role('support', 'شكوى جديدة ' || t.ref, t.subject, '#/admin/support');
  return t;
end $$;
create or replace function public.ticket_message(p_ticket text, p_text text, p_status text, p_resolution text) returns void language plpgsql security definer set search_path = public as $$
declare t tickets; staff boolean := my_role() in ('admin','support'); o orders;
begin
  select * into t from tickets where id = p_ticket for update; perform need(t.user_id = uid() or staff, 'FORBIDDEN', 'مش مسموح');
  if coalesce(p_text, '') <> '' then update tickets set messages = messages || jsonb_build_array(jsonb_build_object('by', uid(), 'text', left(p_text, 1000), 'at', now())) where id = t.id; end if;
  if staff then
    update tickets set assignee = coalesce(assignee, uid()), status = coalesce(nullif(p_status, ''), case when status = 'open' and coalesce(p_text, '') <> '' then 'in_progress' else status end), resolution = coalesce(nullif(p_resolution, ''), resolution) where id = t.id returning * into t;
    perform notify(t.user_id, 'رد على شكوتك ' || t.ref, left(coalesce(p_text, ''), 80), '#/me/support');
    if t.status = 'resolved' and t.order_id is not null then select * into o from orders where id = t.order_id; if o.status = 'disputed' then perform move_order(o.id, 'delivered', 'admin', t.resolution); end if; end if;
  elsif t.status in ('waiting_customer','resolved') then update tickets set status = 'in_progress' where id = t.id; end if;
end $$;

-- ---------- admin ----------
create or replace function public.review_kitchen(p_kitchen text, p_decision text, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare k kitchens;
begin
  perform need(is_admin(), 'FORBIDDEN', 'للإدارة فقط'); select * into k from kitchens where id = p_kitchen for update;
  if p_decision = 'approve' then
    update kitchens set status = 'active', sub_end = case when sub_valid(k) then sub_end else now() + interval '14 days' end, trial = not sub_valid(k), plan_id = coalesce(plan_id, 'starter') where id = k.id;
    perform notify(k.owner_id, '🎉 تم اعتماد مطبخك', 'معاك ١٤ يوم تجربة مجانية. ضيف المنيو وابدأ استقبل طلبات.', '#/k');
  elsif p_decision = 'reject' then update kitchens set status = 'rejected' where id = k.id; perform notify(k.owner_id, 'طلب تسجيل المطبخ اترفض', p_note, '#/k');
  elsif p_decision = 'suspend' then update kitchens set status = 'suspended' where id = k.id; perform notify(k.owner_id, 'تم إيقاف المطبخ', p_note, '#/k');
  elsif p_decision = 'reactivate' then update kitchens set status = 'active' where id = k.id; perform notify(k.owner_id, 'تم إعادة تفعيل المطبخ', '', '#/k');
  else perform err('DECISION', 'قرار غير معروف'); end if;
  perform audit_log('kitchen.' || p_decision, 'kitchen:' || k.id, jsonb_build_object('note', p_note));
end $$;
create or replace function public.set_kitchen_commission(p_kitchen text, p_value numeric) returns void language plpgsql security definer set search_path = public as $$
begin perform need(is_admin(), 'FORBIDDEN', 'للإدارة فقط'); perform audit_log('kitchen.commission', 'kitchen:' || p_kitchen, jsonb_build_object('to', p_value)); update kitchens set commission = case when p_value is null then null else greatest(0, least(50, p_value)) end where id = p_kitchen; end $$;
create or replace function public.set_user_status(p_user text, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare u profiles;
begin
  perform need(is_admin(), 'FORBIDDEN', 'للإدارة فقط'); perform need(p_status in ('active','suspended'), 'STATE', 'حالة غير صحيحة');
  select * into u from profiles where id = p_user; perform need(u.role <> 'admin', 'FORBIDDEN', 'مينفعش');
  update profiles set status = p_status, online = case when p_status = 'active' then online else false end where id = u.id;
  if u.role = 'courier' and p_status = 'active' then perform notify(u.id, 'تم تفعيل حسابك كمندوب', '', '#/c'); end if;
  perform audit_log('user.' || p_status, 'user:' || u.id, null);
end $$;
create or replace function public.reassign(p_order text, p_courier text) returns void language plpgsql security definer set search_path = public as $$
declare o orders; t tasks; c profiles;
begin
  perform need(my_role() in ('admin','support'), 'FORBIDDEN', 'مش مسموح');
  select * into o from orders where id = p_order; select * into t from tasks where order_id = o.id and status in ('open','accepted','picked');
  perform need(t.status in ('open','accepted'), 'STATE', 'مينفعش بعد الاستلام');
  if t.courier_id is not null then perform release_task(t.id, 'إعادة إسناد من الإدارة'); end if;
  if coalesce(p_courier, '') <> '' then
    select * into c from profiles where id = p_courier and role = 'courier' and status = 'active'; perform need(c.id is not null, 'NF', 'المندوب مش متاح');
    update tasks set status = 'accepted', courier_id = c.id, accepted_at = now(), history = history || jsonb_build_array(jsonb_build_object('to','accepted','by',uid(),'at',now(),'note','admin')) where order_id = o.id and status = 'open';
    update orders set courier_id = c.id where id = o.id returning * into o;
    if o.status = 'ready' then perform move_order(o.id, 'courier_assigned', 'system'); end if;
    perform notify(c.id, 'اتسندتلك مهمة ' || o.ref, '', '#/c');
  end if;
  perform audit_log('order.reassign', 'order:' || o.id, jsonb_build_object('courier', p_courier));
end $$;
create or replace function public.admin_retry_delivery(p_order text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform need(is_admin(), 'FORBIDDEN', 'للإدارة فقط'); perform move_order(p_order, 'out_for_delivery', 'admin', 'محاولة تانية');
  update tasks set status = 'picked' where id = (select id from tasks where order_id = p_order and status = 'failed' order by created_at desc limit 1);
end $$;
create or replace function public.save_plan(f jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform need(is_admin(), 'FORBIDDEN', 'للإدارة فقط');
  insert into plans (id, name, price, days, max_products, features, active) values (coalesce(nullif(f->>'id', ''), gen_random_uuid()::text), jsonb_build_object('ar', f->>'nameAr', 'en', coalesce(nullif(f->>'nameEn', ''), f->>'nameAr')),
    (f->>'price')::numeric, coalesce((f->>'days')::int, 30), coalesce((f->>'maxProducts')::int, 30), jsonb_build_object('ar', coalesce(f->>'featAr', ''), 'en', coalesce(f->>'featEn', '')), coalesce((f->>'active')::boolean, true))
  on conflict (id) do update set name = excluded.name, price = excluded.price, days = excluded.days, max_products = excluded.max_products, features = excluded.features, active = excluded.active;
  perform audit_log('plan.save', 'plan:' || coalesce(f->>'id', 'new'), f);
end $$;
create or replace function public.save_settings(f jsonb) returns void language plpgsql security definer set search_path = public as $$
declare allowed text[] := array['commissionRate','courierFeePerOrder','paymentMode','otpMode','supportPhone','reviewWindowDays','demoAccounts']; k text;
begin
  perform need(is_admin(), 'FORBIDDEN', 'للإدارة فقط');
  for k in select jsonb_object_keys(f) loop perform need(k = any(allowed), 'KEY', 'إعداد غير معروف: ' || k); end loop;
  if f ? 'commissionRate' then perform need((f->>'commissionRate')::numeric between 0 and 50, 'RANGE', 'العمولة من ٠ لـ ٥٠'); end if;
  update settings set data = data || f where id = 1; perform audit_log('settings', 'settings', f);
end $$;
create or replace function public.save_area_fee(p_area text, p_fee numeric) returns void language plpgsql security definer set search_path = public as $$
begin perform need(is_admin(), 'FORBIDDEN', 'للإدارة فقط'); perform need(p_fee >= 0, 'RANGE', 'رسوم غير صحيحة'); update areas set fee = p_fee where id = p_area; perform audit_log('zone.fee', 'area:' || p_area, jsonb_build_object('to', p_fee)); end $$;
create or replace function public.record_payout(p_party text, p_party_id text, p_amount numeric, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare bal numeric; who text;
begin
  perform need(my_role() in ('admin','finance'), 'FORBIDDEN', 'مش مسموح'); perform need(p_party in ('kitchen','courier') and coalesce(p_amount, 0) <> 0, 'AMOUNT', 'اكتب المبلغ');
  select coalesce(sum(amount), 0) into bal from ledger where party = p_party and party_id = p_party_id;
  if p_amount > 0 then perform need(p_amount <= bal + 0.001, 'TOO_MUCH', 'المبلغ أكبر من المستحق'); end if;
  perform ledger_add(p_party, p_party_id, 'payout', -p_amount, null, coalesce(nullif(p_note, ''), case when p_amount > 0 then 'تحويل من المنصة' else 'توريد كاش للمنصة' end));
  update ledger set settled = true where party = p_party and party_id = p_party_id;
  who := case when p_party = 'kitchen' then (select owner_id from kitchens where id = p_party_id) else p_party_id end;
  perform notify(who, 'تسوية مالية', abs(p_amount) || ' ج.م', case when p_party = 'kitchen' then '#/k/finance' else '#/c/earnings' end);
  perform audit_log('payout', p_party || ':' || p_party_id, jsonb_build_object('amount', p_amount));
end $$;

-- ---------- login helper: username / phone → internal auth e-mail (never reveals whether it exists) ----------
create or replace function public.login_email(p_id text) returns text language plpgsql stable security definer set search_path = public as $$
declare ph text := norm_phone(p_id); u profiles;
begin
  select * into u from profiles where username = lower(trim(p_id)) or (ph is not null and phone = ph) or lower(email) = lower(trim(p_id)) limit 1;
  return coalesce(u.phone, coalesce(ph, md5(lower(trim(p_id))))) || '@users.mysofra.app';
end $$;
grant execute on function public.login_email(text) to anon, authenticated;

-- ---------- daily jobs (pg_cron): subscription reminders ----------
create or replace function public.subscription_sweep() returns void language plpgsql security definer set search_path = public as $$
declare k kitchens;
begin
  for k in select * from kitchens where sub_end is not null and not expiry_warned and sub_end between now() and now() + interval '5 days' loop
    update kitchens set expiry_warned = true where id = k.id; perform notify(k.owner_id, 'اشتراكك بينتهي قريب', 'جدد علشان الطلبات ما تقفش.', '#/k/subscription'); end loop;
  for k in select * from kitchens where sub_end is not null and not expired_notified and sub_end <= now() loop
    update kitchens set expired_notified = true where id = k.id; perform notify(k.owner_id, 'انتهى اشتراكك', 'مش هتستقبل طلبات جديدة لحد التجديد. الطلبات المقبولة هتكمل عادي.', '#/k/subscription'); end loop;
end $$;
revoke execute on function public.subscription_sweep() from anon, authenticated;

-- lock down: internal helpers are not callable from the browser
revoke execute on function public.move_order(text, text, text, text), public.ledger_add(text, text, text, numeric, text, text), public.notify(text, text, text, text),
  public.notify_kitchen(text, text, text, text), public.notify_role(text, text, text, text), public.audit_log(text, text, jsonb) from anon, authenticated;
