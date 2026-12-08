-- EXECUTE is granted to PUBLIC by default, so internal helpers must be revoked from public too.
revoke execute on function
  public.confirm_payment(text, boolean, text, numeric, text), public.move_order(text, text, text, text), public.ledger_add(text, text, text, numeric, text, text),
  public.notify(text, text, text, text), public.notify_kitchen(text, text, text, text), public.notify_role(text, text, text, text), public.audit_log(text, text, jsonb),
  public.after_cancel(text, text, numeric), public.settle_order(text), public.open_task(text), public.request_refund(text, numeric, text, text),
  public.subscription_sweep(), public.assert_menu(text)
from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public;
