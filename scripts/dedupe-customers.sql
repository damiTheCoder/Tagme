-- ============================================================
-- dedupe-customers.sql
--
-- HUMAN-REVIEWABLE REFERENCE for scripts/dedupe-customers.ts.
-- The TypeScript script (scripts/dedupe-customers.ts) performs manual
-- merges only and does not create any index.
-- It also discovers FKs dynamically and writes backup/rollback files.
--
-- This database currently has exactly two FKs to customers:
--   conversations.customer_id
--   orders.customer_id
-- The statements below hardcode those two. If you add another FK later, update
-- this file (the TS script needs no change).
--
-- SAFETY: this file rolls back by default. Review the printed plan, then apply
-- with: psql -v APPLY=1 -f scripts/dedupe-customers.sql
--
-- Run read-only first:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/dedupe-customers.sql
-- ============================================================

\set ON_ERROR_STOP on
\echo '=== CUSTOMER DEDUPE — REVIEW PLAN (ends in ROLLBACK) ==='

BEGIN;

-- 1. Duplicate groups. Empty normalized phones are out of scope.
create temp table _dedupe_groups on commit drop as
select business_id, phone_normalized
from public.customers
where phone_normalized is not null
  and phone_normalized <> ''
group by business_id, phone_normalized
having count(*) > 1;

-- 2. Per-row stats + the survivor inputs.
create temp table _dedupe_stats on commit drop as
select c.*,
       (select max(v.last_message_at)
          from public.conversations v
         where v.customer_id = c.id) as last_conv_at,
       (select count(*)
          from public.conversations v
         where v.customer_id = c.id) as conversation_count,
       (select count(*)
          from public.orders o
         where o.customer_id = c.id) as order_count,
       (select count(*)
          from public.orders o
         where o.customer_id = c.id
           and o.status in ('approved', 'paid')) as sensitive_order_count
from public.customers c
join _dedupe_groups g using (business_id, phone_normalized);

-- 3. REVIEW MANUALLY: differing non-null names, or approved/paid orders.
--    These groups are excluded from the plan entirely.
create temp table _dedupe_review on commit drop as
select business_id,
       phone_normalized,
       count(distinct lower(trim(name)))
         filter (where name is not null and trim(name) <> '') as distinct_names,
       string_agg(distinct name, ' | ') as names,
       max(sensitive_order_count) as sensitive_orders
from _dedupe_stats
group by business_id, phone_normalized
having count(distinct lower(trim(name)))
         filter (where name is not null and trim(name) <> '') > 1
    or max(sensitive_order_count) > 0;

create temp table _dedupe_flagged on commit drop as
select business_id, phone_normalized from _dedupe_review;

-- 4. Survivor policy, exactly:
--    a) most recent non-null conversations.last_message_at
--    b) otherwise earliest created_at
--    c) name present beats no name
--    d) lexicographically smallest id
create temp table _dedupe_survivors on commit drop as
with flags as (
  select business_id,
         phone_normalized,
         bool_or(last_conv_at is not null) as has_conv_ts
  from _dedupe_stats
  group by business_id, phone_normalized
), ranked as (
  select s.*,
         f.has_conv_ts,
         row_number() over (
           partition by s.business_id, s.phone_normalized
           order by s.last_conv_at desc nulls last,
                    (s.name is not null and trim(s.name) <> '') desc,
                    s.id asc
         ) as rn_conv,
         row_number() over (
           partition by s.business_id, s.phone_normalized
           order by s.created_at asc,
                    (s.name is not null and trim(s.name) <> '') desc,
                    s.id asc
         ) as rn_old
  from _dedupe_stats s
  join flags f using (business_id, phone_normalized)
)
select *
from ranked r
where (
        (r.has_conv_ts and r.rn_conv = 1)
        or (not r.has_conv_ts and r.rn_old = 1)
      )
  and not exists (
    select 1
    from _dedupe_flagged f
    where f.business_id = r.business_id
      and f.phone_normalized = r.phone_normalized
  );

-- 5. Non-survivors and name preservation.
create temp table _dedupe_plan on commit drop as
select s.business_id,
       s.phone_normalized,
       s.id as survivor_id,
       s.name as survivor_name,
       n.id as non_survivor_id,
       n.name as non_survivor_name
from _dedupe_survivors s
join _dedupe_stats n using (business_id, phone_normalized)
where n.id <> s.id;

create temp table _dedupe_name_plan on commit drop as
select p.business_id,
       p.phone_normalized,
       p.survivor_id,
       (
         select n.name
         from _dedupe_stats n
         where n.business_id = p.business_id
           and n.phone_normalized = p.phone_normalized
           and n.id <> p.survivor_id
           and n.name is not null
           and trim(n.name) <> ''
         order by n.created_at, n.id
         limit 1
       ) as best_name
from _dedupe_plan p
join _dedupe_survivors s on s.id = p.survivor_id
where s.name is null or trim(s.name) = '';

-- 6. Print the plan.
\echo ''
\echo 'REVIEW MANUALLY (not merged):'
select business_id, phone_normalized, distinct_names, names, sensitive_orders
from _dedupe_review
order by business_id, phone_normalized;

\echo ''
\echo 'SURVIVORS:'
select business_id, phone_normalized, id as survivor_id, name,
       last_conv_at, created_at
from _dedupe_survivors
order by business_id, phone_normalized;

\echo ''
\echo 'NON-SURVIVORS AND DEPENDENTS:'
select p.business_id,
       p.phone_normalized,
       p.survivor_id,
       p.non_survivor_id,
       (select count(*) from public.conversations v
         where v.customer_id = p.non_survivor_id) as conversations,
       (select count(*) from public.orders o
         where o.customer_id = p.non_survivor_id) as orders
from _dedupe_plan p
order by p.business_id, p.phone_normalized, p.non_survivor_id;

\echo ''
\echo 'CROSS-TENANT SAME PHONE (informational only; never merged):'
select phone_normalized, count(distinct business_id) as tenants
from public.customers
where phone_normalized is not null
  and phone_normalized <> ''
group by phone_normalized
having count(distinct business_id) > 1
order by tenants desc;

\if :{?APPLY}
-- 7. Re-point every dependent row BEFORE deleting.
update public.conversations v
set customer_id = p.survivor_id
from _dedupe_plan p
where v.customer_id = p.non_survivor_id;

update public.orders o
set customer_id = p.survivor_id
from _dedupe_plan p
where o.customer_id = p.non_survivor_id;

update public.customers c
set name = n.best_name
from _dedupe_name_plan n
where c.id = n.survivor_id;

-- 8. Refuse to delete if any dependent row still points at a non-survivor.
do $$
begin
  if exists (
    select 1
    from public.conversations v
    join pg_temp._dedupe_plan p on v.customer_id = p.non_survivor_id
  ) then
    raise exception 'conversations still reference non-survivors';
  end if;

  if exists (
    select 1
    from public.orders o
    join pg_temp._dedupe_plan p on o.customer_id = p.non_survivor_id
  ) then
    raise exception 'orders still reference non-survivors';
  end if;
end $$;

delete from public.customers c
using _dedupe_plan p
where c.id = p.non_survivor_id
  and c.business_id = p.business_id;

-- 9. No unique index. Phone is a matching heuristic, not an identity key.
--    Migration 19 retires idx_customers_business_phone_norm_unique.
--    See docs/customer-identity-decision.md. This SQL reference never creates it.
\else
\echo 'DRY RUN: mutation block skipped (no updates, deletes, or index creation).'
\endif

\echo ''
\echo 'PLAN SUMMARY:'
select (select count(*) from _dedupe_plan) as rows_to_delete,
       (select count(*) from _dedupe_review) as groups_skipped;

-- Default is a dry run. Apply with: psql -v APPLY=1 -f scripts/dedupe-customers.sql
\if :{?APPLY}
\echo 'APPLY MODE: committing.'
COMMIT;
\else
\echo 'DRY RUN: rolling back. Re-run with -v APPLY=1 to commit.'
ROLLBACK;
\endif
