-- ============================================================
-- Migration 19: retire the unique customer phone index plan
-- ============================================================
--
-- Phone number is a matching heuristic for Tagly's market, not a unique
-- customer identity key. Micro-business customers share phones (family plans,
-- shop landlines, recycled numbers), so a unique index on
-- (business_id, phone_normalized) would break legitimate cases.
--
-- This migration formally retires the index that migration 18 attempted to
-- create. It is intentionally idempotent and safe to run twice.
--
-- See docs/customer-identity-decision.md.
--
-- DO NOT re-add this index without a verified-identity feature (e.g. OTP).
-- The non-unique lookup index idx_customers_business_phone_norm stays.
-- This migration does not touch customers.phone_normalized or any other index.
-- ============================================================

drop index if exists idx_customers_business_phone_norm_unique;
