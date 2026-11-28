-- ============================================================
-- Migration 18: relay idempotency, identity normalization, token metadata
-- Run after migration_17_channel_relay.sql.
-- ============================================================

-- ---------------------------------------------------------------------------
-- 1. Orders idempotency (closes: a relay retry can create a second order)
--
-- The create_order tool writes the inbound Meta message id here. A retried
-- webhook re-selects this row instead of inserting another order.
-- ---------------------------------------------------------------------------
alter table orders add column if not exists meta_message_id text;

create unique index if not exists idx_orders_meta_message_unique
  on orders (meta_message_id)
  where meta_message_id is not null;

create index if not exists idx_orders_meta_message_lookup
  on orders (meta_message_id)
  where meta_message_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Customer phone normalization (closes: same human = two customers)
--
-- customers.phone stays the display/original value.
-- customers.phone_normalized is the match key: digits only, no leading '+'.
-- Do NOT drop customers.phone.
-- ---------------------------------------------------------------------------
alter table customers add column if not exists phone_normalized text;

-- Backfill existing rows once. New inserts set both columns in application code.
update customers
set phone_normalized = regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')
where phone_normalized is null;

-- Lookup index (safe on any data).
create index if not exists idx_customers_business_phone_norm
  on customers (business_id, phone_normalized)
  where phone_normalized is not null and phone_normalized <> '';

-- Unique index closes the concurrent-create race. This database currently has
-- duplicate normalized phones (test data), so creating it would fail the whole
-- migration. Guard it: create when clean, otherwise skip loudly. After
-- deduplicating the reported groups, re-run the CREATE UNIQUE INDEX statement.
do $$
begin
  if exists (
    select 1
    from public.customers
    where coalesce(phone_normalized, '') <> ''
    group by business_id, phone_normalized
    having count(*) > 1
  ) then
    raise notice
      'Skipping idx_customers_business_phone_norm_unique: duplicate normalized phones exist. Deduplicate, then run: create unique index if not exists idx_customers_business_phone_norm_unique on customers (business_id, phone_normalized) where phone_normalized is not null and phone_normalized <> '''';';
  else
    execute 'create unique index if not exists idx_customers_business_phone_norm_unique on customers (business_id, phone_normalized) where phone_normalized is not null and phone_normalized <> ''''';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. WhatsApp token metadata (partial mitigation for plaintext token risk)
--
-- Full Vault encryption is out of scope. These columns give token rotation and
-- disconnected-tenant state a home without another migration later.
--
-- NOTE: existing rows are intentionally NOT backfilled to whatsapp_connected =
-- true. Mark a tenant connected only after onboarding re-verifies it.
-- ---------------------------------------------------------------------------
alter table businesses
  add column if not exists whatsapp_connected boolean not null default false;

alter table businesses
  add column if not exists whatsapp_token_updated_at timestamptz;

alter table businesses
  add column if not exists whatsapp_disconnected_reason text;
