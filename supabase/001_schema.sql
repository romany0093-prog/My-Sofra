-- My Sofra – schema + Row Level Security
-- Every table has RLS. Browsers read only what their role may see; every write that matters
-- goes through the SECURITY DEFINER functions in 002_functions.sql, which check role and state.
-- Column names are snake_case; the site maps them to camelCase automatically.

create extension if not exists pgcrypto;

-- ---------- reference data ----------
create table public.settings (id int primary key default 1 check (id = 1), data jsonb not null default '{}'::jsonb);
create table public.govs (id text primary key, name jsonb not null, sort int default 0);
create table public.areas (id text primary key, gov text not null references public.govs(id), name jsonb not null, lat double precision, lng double precision, fee numeric(10,2) not null default 25, active boolean not null default true, sort int default 0);
create table public.plans (id text primary key default gen_random_uuid()::text, name jsonb not null, price numeric(10,2) not null check (price >= 0), days int not null default 30 check (days > 0), max_products int not null default 30, features jsonb default '{}'::jsonb, active boolean not null default true);

-- ---------- people ----------
create table public.profiles (
  id text primary key,                                  -- = auth.users.id
  role text not null default 'customer' check (role in ('customer','chef','staff','courier','admin','finance','support')),
  name text not null, username text not null unique, phone text not null unique, email text,
  phone_verified boolean not null default false,
  status text not null default 'active' check (status in ('active','pending','suspended')),
  kitchen_id text, perms text[] default '{}',
  vehicle text, online boolean default false, areas text[] default '{}',
  created_at timestamptz not null default now()
);
create index on public.profiles (kitchen_id);

create table public.kitchens (
  id text primary key default gen_random_uuid()::text,
  owner_id text not null references public.profiles(id),
  name jsonb not null, type text not null default 'home' check (type in ('home','commercial')),
  gov text references public.govs(id), area text references public.areas(id), lat double precision, lng double precision,
  areas_served text[] not null default '{}', address jsonb default '{}'::jsonb, phone text, whatsapp text,
  cuisines text[] default '{}', art text default 'default', bio jsonb default '{}'::jsonb, color text default '#B5482F', cover text,
  status text not null default 'pending' check (status in ('pending','active','busy','closed','suspended','rejected')),
  open text default '12:00', close text default '22:00',
  self_delivery boolean default true, platform_delivery boolean default false, delivery_fee numeric(10,2),
  min_order numeric(10,2) default 0, prep_min int default 45,
  commission numeric(5,2) check (commission is null or (commission >= 0 and commission <= 50)),
  rating numeric(3,2) default 0, rating_count int default 0,
  plan_id text references public.plans(id), sub_end timestamptz, trial boolean default false, expiry_warned boolean default false, expired_notified boolean default false,
  docs text[] default '{}', created_at timestamptz not null default now()
);
alter table public.profiles add constraint profiles_kitchen_fk foreign key (kitchen_id) references public.kitchens(id) on delete set null;
create table public.sections (id text primary key default gen_random_uuid()::text, kitchen_id text not null references public.kitchens(id) on delete cascade, name jsonb not null, sort int default 0);
create table public.products (
  id text primary key default gen_random_uuid()::text, kitchen_id text not null references public.kitchens(id) on delete cascade, section_id text references public.sections(id) on delete set null,
  name jsonb not null, "desc" jsonb default '{}'::jsonb, price numeric(10,2) not null check (price > 0), art text default 'default', img text,
  variants jsonb not null default '[]'::jsonb, addons jsonb not null default '[]'::jsonb,
  available boolean not null default true, prep_min int default 45, daily_limit int, sort int default 0
);
create index on public.products (kitchen_id);
create table public.addresses (
  id text primary key default gen_random_uuid()::text, user_id text not null references public.profiles(id) on delete cascade,
  label text default 'home', name text, phone text, gov text, area text references public.areas(id), street text not null, building text not null, floor text not null, apt text not null, landmark text,
  lat double precision, lng double precision, is_default boolean default false
);

-- ---------- orders and money ----------
create table public.orders (
  id text primary key default gen_random_uuid()::text, ref text not null unique,
  customer_id text not null references public.profiles(id), kitchen_id text not null references public.kitchens(id),
  address jsonb not null, items jsonb not null,                     -- snapshot at order time (names, prices, options)
  subtotal numeric(10,2) not null, delivery_fee numeric(10,2) not null default 0, discount numeric(10,2) not null default 0, total numeric(10,2) not null,
  commission_rate numeric(5,2) not null, commission numeric(10,2) not null, kitchen_net numeric(10,2) not null,
  pay_method text not null check (pay_method in ('online','cod')), pay_status text not null,
  status text not null, delivery_mode text not null check (delivery_mode in ('kitchen','platform')),
  prep_eta int, accepted_at timestamptz, notes text, idem_key text not null, courier_id text references public.profiles(id), cash_collector text,
  settled boolean default false, delivered_at timestamptz, cash_collected_at timestamptz,
  history jsonb not null default '[]'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (customer_id, idem_key)
);
create index on public.orders (kitchen_id, status); create index on public.orders (customer_id); create index on public.orders (courier_id);
create table public.payments (id text primary key default gen_random_uuid()::text, order_id text not null references public.orders(id), method text, amount numeric(10,2) not null, status text not null, txn text, idem_key text not null unique, attempt int default 1, provider text, created_at timestamptz default now());
create table public.payment_events (event_id text primary key, provider text, payload jsonb, received_at timestamptz default now());
create table public.refunds (id text primary key default gen_random_uuid()::text, ref text unique, order_id text not null references public.orders(id), amount numeric(10,2) not null check (amount > 0), reason text, bearer text default 'none', status text not null default 'pending', txn text, created_at timestamptz default now(), processed_at timestamptz);
create table public.tasks (id text primary key default gen_random_uuid()::text, order_id text not null references public.orders(id), area text, kitchen_id text, courier_id text references public.profiles(id), status text not null default 'open', fee numeric(10,2) not null, previous text, accepted_at timestamptz, history jsonb default '[]'::jsonb, created_at timestamptz default now());
create unique index tasks_one_active on public.tasks (order_id) where status in ('open','accepted','picked');
create table public.ledger (id text primary key default gen_random_uuid()::text, ref text not null unique, party text not null check (party in ('kitchen','courier','platform')), party_id text not null, type text not null, amount numeric(12,2) not null, currency text not null default 'EGP', order_id text references public.orders(id), at timestamptz not null default now(), settled boolean default false, note text);
create index on public.ledger (party, party_id);
create table public.subs (id text primary key default gen_random_uuid()::text, kitchen_id text not null references public.kitchens(id), plan_id text references public.plans(id), start timestamptz, "end" timestamptz, amount numeric(10,2), status text default 'active', paid_at timestamptz, txn text);
create table public.reviews (id text primary key default gen_random_uuid()::text, order_id text unique references public.orders(id), kitchen_id text not null references public.kitchens(id), customer_id text references public.profiles(id), customer_name text, rating int not null check (rating between 1 and 5), text text, reply text default '', at timestamptz default now());
create table public.tickets (id text primary key default gen_random_uuid()::text, ref text unique, user_id text not null references public.profiles(id), order_id text references public.orders(id), category text, subject text, status text not null default 'open', assignee text references public.profiles(id), messages jsonb not null default '[]'::jsonb, resolution text default '', created_at timestamptz default now());
create table public.notifs (id text primary key default gen_random_uuid()::text, "to" text not null references public.profiles(id) on delete cascade, title text not null, body text, link text, read boolean default false, at timestamptz default now());
create index on public.notifs ("to", at desc);
create table public.audit (id bigserial primary key, at timestamptz default now(), by text, action text not null, entity text, data jsonb);
create table public.kyc (user_id text primary key references public.profiles(id) on delete cascade, national_id text, notes text);   -- private, admin only
create table public.otps (phone text not null, code_hash text not null, purpose text not null default 'verify', at timestamptz not null default now(), tries int not null default 0);
create index on public.otps (phone, at desc);

-- ---------- helpers ----------
create or replace function public.uid() returns text language sql stable as $$ select auth.uid()::text $$;
create or replace function public.my_role() returns text language sql stable security definer set search_path = public as $$ select role from profiles where id = auth.uid()::text and status = 'active' $$;
create or replace function public.my_kitchen() returns text language sql stable security definer set search_path = public as $$ select kitchen_id from profiles where id = auth.uid()::text and role in ('chef','staff') and status = 'active' $$;
create or replace function public.is_staff() returns boolean language sql stable as $$ select coalesce(public.my_role() in ('admin','finance','support'), false) $$;
create or replace function public.is_admin() returns boolean language sql stable as $$ select coalesce(public.my_role() = 'admin', false) $$;

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['settings','govs','areas','plans','profiles','kitchens','sections','products','addresses','orders','payments','payment_events','refunds','tasks','ledger','subs','reviews','tickets','notifs','audit','otps','kyc'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
  end loop;
end $$;
-- public catalogue
create policy settings_read on public.settings for select using (true);
create policy govs_read on public.govs for select using (true);
create policy areas_read on public.areas for select using (true);
create policy plans_read on public.plans for select using (active or public.is_staff() or public.my_kitchen() is not null);
create policy kitchens_read on public.kitchens for select using (status in ('active','busy','closed') or owner_id = public.uid() or id = public.my_kitchen() or public.is_staff());
create policy sections_read on public.sections for select using (exists (select 1 from public.kitchens k where k.id = kitchen_id));
create policy products_read on public.products for select using (exists (select 1 from public.kitchens k where k.id = kitchen_id));
create policy reviews_read on public.reviews for select using (true);
-- people: yourself, staff, and the minimum the other side of an order needs (via functions, not raw rows)
create policy profiles_self on public.profiles for select using (id = public.uid() or public.is_staff() or (kitchen_id is not null and kitchen_id = public.my_kitchen() and public.my_role() = 'chef'));
create policy addresses_own on public.addresses for select using (user_id = public.uid() or public.is_staff());
-- orders: customer, the kitchen, the assigned courier, staff
create policy orders_read on public.orders for select using (customer_id = public.uid() or kitchen_id = public.my_kitchen() or courier_id = public.uid() or public.is_staff()
  or (public.my_role() = 'courier' and exists (select 1 from public.tasks t where t.order_id = orders.id and t.status = 'open')));
create policy payments_read on public.payments for select using (public.is_staff() or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = public.uid()));
create policy refunds_read on public.refunds for select using (public.is_staff() or exists (select 1 from public.orders o where o.id = order_id and (o.customer_id = public.uid() or o.kitchen_id = public.my_kitchen())));
create policy tasks_read on public.tasks for select using (public.is_staff() or courier_id = public.uid() or kitchen_id = public.my_kitchen()
  or (status = 'open' and exists (select 1 from public.profiles p where p.id = public.uid() and p.role = 'courier' and p.status = 'active' and p.online and area = any(p.areas))));
create policy ledger_read on public.ledger for select using (my_role() in ('admin','finance') or (party = 'kitchen' and party_id = public.my_kitchen() and public.my_role() = 'chef') or (party = 'courier' and party_id = public.uid()));
create policy subs_read on public.subs for select using (public.is_staff() or kitchen_id = public.my_kitchen());
create policy tickets_read on public.tickets for select using (user_id = public.uid() or public.my_role() in ('admin','support'));
create policy notifs_read on public.notifs for select using ("to" = public.uid());
create policy audit_read on public.audit for select using (public.is_admin());
-- payment_events and otps: no policies = no browser access at all
create policy kyc_admin on public.kyc for select using (public.is_admin());
