-- ============================================================
-- Migration 17: WhatsApp relay (Node-RED) support
-- Run after migration_16_whatsapp.sql.
--
-- Adds only the columns/indexes the relay needs. No new tables.
-- ============================================================

-- Idempotency for inbound Meta messages.
-- Stored on BOTH rows:
--   * user row      -> Meta wamid (unique partial index prevents duplicates)
--   * assistant row -> same wamid (lookup only, so a replay returns the reply)
alter table messages add column if not exists meta_message_id text;

create unique index if not exists idx_messages_meta_message_user
  on messages (meta_message_id)
  where meta_message_id is not null and role = 'user';

create index if not exists idx_messages_meta_message_lookup
  on messages (meta_message_id, role)
  where meta_message_id is not null;

-- Keep web and WhatsApp threads separate for the same customer.
-- Existing rows become 'web' so the current web chat is unchanged.
alter table conversations
  add column if not exists channel text not null default 'web';

create index if not exists idx_conversations_channel_active
  on conversations (business_id, customer_id, channel, status);

-- Customer lookup by WhatsApp wa_id (stored in customers.phone).
create index if not exists idx_customers_business_phone
  on customers (business_id, phone);

-- Cross-tenant safety: one business per WhatsApp phone number ID.
-- Safe to add here because the production check found no duplicates.
create unique index if not exists idx_businesses_whatsapp_phone_unique
  on businesses (whatsapp_phone_number_id)
  where whatsapp_phone_number_id is not null;
