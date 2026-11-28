# Customer Dedupe Runbook

Diagnostic and **manual-merge** runbook for duplicate `customers` rows sharing
`(business_id, phone_normalized)`.

## Identity decision (read first)

Read [customer-identity-decision.md](./customer-identity-decision.md).

- Phone number is a matching heuristic, **not** a unique identity key.
- `idx_customers_business_phone_norm_unique` **will never be created**.
  Migration 19 formally retires it.
- Success is **not** “index created”. Success is: duplicate groups reviewed and
  either merged manually (confirmed same person) or left in place (confirmed
  shared phone).
- Fix 3 is **closed by design decision**; no index will be created.
- Duplicate rows for a shared phone are expected, not a bug.

> **Script note:** `scripts/dedupe-customers.ts` performs manual merges
> only. It does not create any index. See
> [customer-identity-decision.md](./customer-identity-decision.md) for why
> there is no unique index on (business_id, phone_normalized).

The TypeScript script is the diagnostic tool. The SQL file is a human-reviewable
reference and rolls back by default.

---

## 0. Current state (verified)

FKs to `public.customers`:

```
conversations.customer_id  -> customers.id
orders.customer_id         -> customers.id
```

No other table has a direct FK to `customers`. `messages` follows
`conversations` and needs no direct re-point.

Duplicate groups:

| business_id | phone_normalized | rows | names | sensitive orders |
|---|---|---:|---|---|
| `5be3accf…` | shared phone (redacted) | 7 | 7 distinct names (redacted) | 2 approved |
| `e8269f82…` | shared phone (redacted) | 2 | 2 spelling variants (redacted) | none |

Both groups are **REVIEW MANUALLY**. That is expected and correct. There is no
unique index to create; leave shared-phone groups alone. The 2-row group can be
merged manually only if a human confirms it is one person.

The same normalized phone also appears in two other tenants. That is legal:
there is no unique phone constraint at all, and the script groups by tenant and
never merges across tenants.

---

## 1. Pre-flight

### 1.1 Snapshot / backup

Supabase Dashboard → **Database → Backups** → take an on-demand backup.

Or take a logical dump before touching anything:

```bash
pg_dump "$DATABASE_URL" \
  --no-owner --no-privileges \
  -Fc -f tagly-pre-dedupe-$(date +%Y%m%d-%H%M%S).dump
```

Verify the dump is readable:

```bash
pg_restore --list tagly-pre-dedupe-*.dump | head
```

Do not continue without a restore you can actually use.

### 1.2 Confirm the FK set

```bash
psql "$DATABASE_URL" -c '\d customers'
psql "$DATABASE_URL" -c '\d conversations'
psql "$DATABASE_URL" -c '\d orders'
```

Cross-check in the catalog:

```sql
select conname,
       conrelid::regclass as table_name,
       a.attname as column_name
from pg_constraint c
join pg_attribute a
  on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
where c.contype = 'f'
  and c.confrelid = 'public.customers'::regclass
order by 1;
```

If a new table appears (e.g. `reviews`, `loyalty_points`, `notes`), the TS
script will discover and re-point it automatically. The SQL reference hardcodes
only `conversations` and `orders`; update it if the FK set changed.

### 1.3 Inspect the duplicate groups

```sql
select c.business_id,
       c.phone_normalized,
       count(*) as rows,
       array_agg(c.id order by c.created_at) as ids,
       array_agg(c.name order by c.created_at) as names,
       array_agg((select count(*) from conversations v where v.customer_id = c.id)
                 order by c.created_at) as conversations,
       array_agg((select count(*) from orders o where o.customer_id = c.id)
                 order by c.created_at) as orders
from customers c
where c.phone_normalized is not null
  and c.phone_normalized <> ''
group by c.business_id, c.phone_normalized
having count(*) > 1
order by c.business_id, c.phone_normalized;
```

Confirm every group is one tenant. The script groups by `business_id` and has no
cross-tenant merge path.

---

## 2. Dry run (default)

```bash
cd /Users/daminathan/Desktop/Tagly/Tagme
DATABASE_URL='postgresql://...' node scripts/dedupe-customers.ts
```

If Node cannot execute `.ts` directly:

```bash
npx tsx scripts/dedupe-customers.ts
```

Banner must say:

```
DRY RUN — no changes made.
```

Expected shape against the current database:

```
DRY RUN — no changes made.
Discovered 2 FK(s) to public.customers: public.conversations.customer_id, public.orders.customer_id
Note: 1 normalized phone(s) appear in multiple tenants. They are not merged; grouping is per business_id.
Duplicate groups found: 2
  mergeable: 0
  REVIEW MANUALLY: 2

Group business_id=5be3accf-... phone_normalized=<redacted> rows=7
  REVIEW MANUALLY: names differ: 7 distinct names (redacted); approved/paid orders on ...
    - id=... name="<redacted>" phone="<redacted>" conversations=1 orders=1
    ...

Group business_id=e8269f82-... phone_normalized=<redacted> rows=2
  REVIEW MANUALLY: names differ: 2 spelling variants (redacted)
    - id=... name="<redacted>" ...
    - id=... name="<redacted>" ...

Summary (DRY RUN):
  groups merged (would): 0
  groups skipped (manual review): 2
  rows deleted (would): 0
  dependent rows re-pointed (would): 0
  unique index exists: no
  backup file: n/a (dry run)
  rollback file: n/a (dry run)
```

Look for:

- any group you did not expect;
- any group marked `REVIEW MANUALLY` (do not merge these without a human decision);
- any non-survivor with approved/paid orders;
- re-point counts that look too high (wrong tenant / wrong phone).

Current data is expected to show **0 mergeable groups**. Apply is only for a
group a human has confirmed is the same person; do not use it to force an index
or to merge shared-phone groups.

---

## 2.1 Verify the fix (index-free script)

Run these two checks before applying:

```bash
grep -n "CREATE UNIQUE INDEX" scripts/dedupe-customers.ts scripts/dedupe-customers.sql
```

Expected: **zero matches** (grep exits 1).

Then run the dry run:

```bash
DATABASE_URL='postgresql://...' node scripts/dedupe-customers.ts
```

Expected:

- completes successfully with exit code 0;
- prints the two `REVIEW MANUALLY` groups;
- prints `groups merged (would): 0`;
- contains no summary line matching `/index (created|exists)/i`;
- backup and rollback lines say `n/a (dry run)`.

No “index created” or “index exists” line is expected. This is the whole test;
no test framework is added.

---

## 3. Apply

Only after the dry run shows mergeable groups you have approved:

```bash
cd /Users/daminathan/Desktop/Tagly/Tagme
DATABASE_URL='postgresql://...' \
DEDUPE_BACKUP_DIR=/secure/path \
node scripts/dedupe-customers.ts --apply
```

Banner must say:

```
APPLY MODE — changes will be committed.
```

What happens:

1. Backup and rollback files are written before any mutation:
   ```
   dedupe-customers-backup-<timestamp>.json
   dedupe-customers-rollback-<timestamp>.sql
   ```
   Default directory is the current working directory; `DEDUPE_BACKUP_DIR`
   overrides it. Files are mode `0600` and gitignored.
2. Every re-point and delete runs in one `BEGIN … COMMIT`.
3. Any failure rolls back everything. The script then prints the duplicate
   groups that still need attention.

If it aborts:

- read the “Groups that still need attention” section;
- the database should be unchanged (transaction rolled back);
- verify with the duplicate query in §1.3;
- do not retry blindly — resolve the named groups first.

Current data: apply will merge 0 groups and print `No mergeable groups. Nothing
to apply.` There is no index step and nothing is committed. Do not use apply to
force a merge.

---

## 4. Post-apply verification

Duplicate groups (excluding empty normalized phones) are **expected**. Use this
query to review what remains; it is not a pass/fail:

```sql
select business_id, phone_normalized, count(*)
from customers
where phone_normalized is not null
  and phone_normalized <> ''
group by business_id, phone_normalized
having count(*) > 1;
```

The unique index must **not** exist (migration 19 retired it):

```bash
psql "$DATABASE_URL" -c "select indexname from pg_indexes where indexname = 'idx_customers_business_phone_norm_unique';"
# expect 0 rows
```

No orphan FK rows:

```sql
select count(*) from conversations v
left join customers c on c.id = v.customer_id
where c.id is null;

select count(*) from orders o
left join customers c on c.id = o.customer_id
where c.id is null;
```

There is no 23505 race fallback in `findOrCreateCustomer`. Concurrent
first-message races can create duplicate customer rows by design; that is an
accepted consequence of the identity decision.

---

## 5. Rollback

Use the generated file, not a hand-written guess:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f dedupe-customers-rollback-<timestamp>.sql
```

The rollback:

- may contain a no-op `drop index if exists`; the unique index should not exist;
- re-inserts every deleted customer row with its original id and columns;
- restores every re-pointed `customer_id` by primary key;
- restores the survivor’s original name.

Caveats:

- Run it before new traffic materially changes the re-pointed rows; restoring a
  `customer_id` by PK overwrites any later change to that row.
- The rollback file contains PII. Delete it after the retention window.

---

## 6. REVIEW MANUALLY handling

The heuristic flags a group when:

- two non-null names differ after `trim().toLowerCase()`, or
- any row has an `orders.status` of `approved` or `paid`.

For each flagged group:

1. Inspect names, creation dates, conversations and orders.
2. Decide:
   - **Same human** (e.g. two spelling variants of one name): pick the canonical name,
     re-point conversations/orders to one customer, and delete the other by
     hand with the same re-point-before-delete order. The script will keep
     flagging the group, which is correct — this is an explicit human merge, not
     an automated one.
   - **Different humans sharing a phone** (family phone, recycled number):
     **do not merge.** There is no unique index by design. Leave the rows in
     place; this is a legitimate shared-phone case.
3. Never merge across `business_id`.
4. Re-run the dry run after manual edits.

Current groups:

- `5be3accf… / <redacted phone>`: seven distinct names and two approved orders.
  Strong signal these are different people or test data. Do not merge without
  product confirmation.
- `e8269f82… / <redacted phone>`: two spelling variants. Possibly the same person;
  still requires a human decision.

---

## 7. Do NOT run this if…

- Review groups are expected. Do not use `--apply` to force a merge or an
  index; apply is only for a group a human has confirmed is the same person.
- Any non-survivor has an `approved` or `paid` order and you have not confirmed
  the merge with the business owner.
- A duplicate group appears to span two `business_id`s. The script groups by
  tenant, but if you see this in inspection output, stop — it is a data bug.
- More than **5** groups are flagged `REVIEW MANUALLY`. Stop and review the data
  model; a script is not the right tool for that volume.
- You have no tested snapshot/restore.
- `DATABASE_URL` points at the wrong project. Confirm the host/project ref.
- You cannot write the backup/rollback files (permissions, disk, read-only FS).
- You are not in a maintenance window or cannot tolerate the table locks.
- You plan to run `--apply` without a human-confirmed same-person decision.

---

## 8. SQL reference

`scripts/dedupe-customers.sql` is the reviewable equivalent. It:

- uses the same survivor policy and review heuristic;
- hardcodes `conversations` and `orders` (the only FKs in this DB);
- **does not create the unique index** (retired by migration 19 and
  `docs/customer-identity-decision.md`);
- rolls back by default; apply with `-v APPLY=1`;
- does not write JSON/SQL backup files, and does not have the TS script’s
  transaction-time dependent-count re-check or table locks.

The script does not create any index. There is no "index created" result
to check. Success means: all targeted groups were merged successfully,
or (in dry-run) reported clearly with survivor and reason.

Run it read-only for a second opinion:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/dedupe-customers.sql
```

Apply manually only after reviewing the plan:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v APPLY=1 -f scripts/dedupe-customers.sql
```
