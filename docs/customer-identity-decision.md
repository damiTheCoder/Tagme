# Customer Identity Decision

**Status:** Decided
**Date:** 28 November 2026
**Scope:** WhatsApp relay customer matching (`lib/channel/conversation.ts`)

---

## 1. The question

Is `(business_id, phone_normalized)` a unique customer identity key for Tagly?

## 2. The answer

**No.** Phone number is a matching heuristic, not a constraint. We keep
`customers.phone_normalized` as a digits-only match key, but we do **not**
enforce uniqueness on it.

## 3. The evidence

A dry run of `scripts/dedupe-customers.ts` against production data found two
duplicate groups:

- **Business `5be3accf…` (phone redacted) — 7 rows, 7 distinct names**,
  each with its own conversation, and **two with approved/paid orders**.
- **Business `e8269f82…` (phone redacted) — 2 rows with two spelling variants**,
  no orders, likely one person with two spellings.

The 7-row group is the decisive case. Seven distinct names, separate
conversations, and paid order history cannot be safely collapsed into one
customer. This is a shared phone (family plan, shop landline, or recycled
number), which is normal in Tagly's market. A unique index would have forced a
destructive merge.

## 4. The consequence

- There is **no unique index** on `(business_id, phone_normalized)`.
- `findOrCreateCustomer` matches on `phone_normalized` when present, falls back
  to exact `phone`, and backfills legacy rows on demand. It does **not**
  enforce identity.
- A concurrent first-message race can create two customer rows for the same
  phone. **This is accepted.**
- Duplicate rows for the same phone are not automatically a bug. They may be
  different people who share a phone.

## 5. What replaces the constraint

A manual merge path. When a business owner (or the operator) confirms two rows
are the same person:

1. Use `scripts/dedupe-customers.ts` to inspect the group.
2. Merge deliberately, re-pointing conversations, orders, and any other FK to
   the survivor before deleting the duplicate.
3. Keep the backup/rollback files.

This is **not automated** and must never merge groups with different names.
The dedupe script now performs manual merges only and does not create any index.
Both current groups should remain `REVIEW MANUALLY` unless a human explicitly
confirms a merge.

## 6. What NOT to do

- Do **not** re-add `idx_customers_business_phone_norm_unique`.
- Do **not** auto-merge groups whose non-null names differ.
- Do **not** treat `phone_normalized` as an identity key in new features:
  - no “find customer by phone” login,
  - no cross-business customer lookup,
  - no `upsert(... onConflict: "business_id,phone_normalized")`,
  - no assumption that a phone maps to exactly one customer.

## 7. When to revisit

Revisit only if Tagly adds a **verified-identity** feature, such as an
OTP-verified phone or a customer account system. At that point the customer has
proven ownership of the number, and phone *can* become a constraint. Until
then, it cannot.

## 8. Sign-off

**Signed off:** 28 November 2026

Decided after dry-run of `scripts/dedupe-customers.ts` against production data
on 28 November 2026.
