-- ---------------------------------------------------------------------------
-- 24. Voice-agent WhatsApp handoff + Tagly admin WABA redirects
--
-- - orders.customer_whatsapp stores the number the caller gives after
--   submit_order; it can differ from the callback/caller phone.
-- - orders.status gains the "awaiting_payment" lifecycle value (text column).
-- - businesses.whatsapp_display_phone_number stores the vendor's WhatsApp
--   number returned by Meta (used by tagly_redirect_vendor).
-- - voice_payment_sent_at records when the post-call payment link went out.
-- ---------------------------------------------------------------------------

alter table public.orders
  add column if not exists customer_whatsapp text,
  add column if not exists voice_payment_sent_at timestamptz,
  add column if not exists voice_payment_method text;

alter table public.businesses
  add column if not exists whatsapp_display_phone_number text;

create index if not exists idx_orders_customer_whatsapp
  on public.orders (customer_whatsapp)
  where customer_whatsapp is not null;

create index if not exists idx_orders_payment_link
  on public.orders (payment_link)
  where payment_link is not null;

comment on column public.orders.customer_whatsapp is
  'WhatsApp number captured from the voice caller for the post-call payment link.';
comment on column public.businesses.whatsapp_display_phone_number is
  'Vendor WhatsApp display number returned by Meta, used for tagly_redirect_vendor.';

notify pgrst, 'reload schema';
