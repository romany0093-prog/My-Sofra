-- Let the two sides of an order see each other's name and phone: the customer sees the assigned courier,
-- the courier and the kitchen see the customer. Nothing else about other users is readable.
revoke execute on function public.release_task(text, text) from public, anon, authenticated;
create or replace function public.order_counterparty(p_profile text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from orders o where
      (o.customer_id = public.uid() and o.courier_id = p_profile)
   or (o.courier_id = public.uid() and o.customer_id = p_profile)
   or (o.kitchen_id = public.my_kitchen() and (o.customer_id = p_profile or o.courier_id = p_profile)))
$$;
grant execute on function public.order_counterparty(text) to anon, authenticated;
create policy profiles_counterparty on public.profiles for select using (public.order_counterparty(id));
