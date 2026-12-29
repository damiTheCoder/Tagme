-- ---------------------------------------------------------------------------
-- 23. WhatsApp order-summary Flow + payment link persistence
--
-- - businesses stores the per-WABA Flow and Utility template IDs created by
--   POST /api/whatsapp/order-flow/setup (or scripts/setup-whatsapp-order-flow.mjs).
--   Flows and templates belong to the tenant's WABA, so they are stored per
--   business rather than in global env vars.
-- - orders stores the Paystack/Flutterwave hosted payment link generated for a
--   voice/Flow order so the Flow completion handler can reuse it.
-- ---------------------------------------------------------------------------

alter table public.businesses
  add column if not exists whatsapp_order_flow_id text,
  add column if not exists whatsapp_order_flow_status text,
  add column if not exists whatsapp_order_flow_template_id text,
  add column if not exists whatsapp_order_flow_template_name text,
  add column if not exists whatsapp_order_flow_template_language text,
  add column if not exists whatsapp_order_flow_template_status text,
  add column if not exists whatsapp_order_flow_synced_at timestamptz;

alter table public.orders
  add column if not exists payment_link text,
  add column if not exists payment_provider text,
  add column if not exists payment_reference text,
  add column if not exists whatsapp_flow_completed_at timestamptz;

comment on column public.businesses.whatsapp_order_flow_id is
  'Published Meta Flow ID for tagly_order_summary (per WABA).';
comment on column public.businesses.whatsapp_order_flow_template_id is
  'Meta message template ID for tagly_order_flow.';
comment on column public.orders.payment_link is
  'Hosted Paystack/Flutterwave payment URL for a Flow/voice order.';

notify pgrst, 'reload schema';
