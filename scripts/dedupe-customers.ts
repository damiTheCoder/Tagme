#!/usr/bin/env node
/**
 * Customer deduplication diagnostic.
 *
 * IMPORTANT: Phone number is NOT a unique identity key on Tagly (see
 * docs/customer-identity-decision.md). There is no unique index on
 * (business_id, phone_normalized), and this script will never create one.
 *
 * What this script is for:
 *   - Diagnosing duplicate normalized phones so a human can decide whether
 *     two rows are the same person (e.g. two spelling variants of one name).
 *   - Performing a human-confirmed merge: re-point conversations, orders, and
 *     any other FK to the survivor, delete the non-survivor, all in one
 *     transaction with a backup and rollback file.
 *
 * What this script is NOT for:
 *   - Auto-merging groups with different names. That is a red flag (shared
 *     phone, recycled number, family plan), not a merge candidate.
 *   - Creating any index. The script does not touch indexes. The unique index
 *     on (business_id, phone_normalized) will never exist; do NOT re-add it
 *     without reading docs/customer-identity-decision.md first.
 *
 * The survivor policy and REVIEW MANUALLY heuristic are unchanged and still
 * correct. Both current groups should remain REVIEW MANUALLY forever unless
 * a human explicitly merges them.
 */

import { Client } from "pg";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const APPLY = process.argv.includes("--apply");
const DRY = process.argv.includes("--dry-run");

if (APPLY && DRY) {
  console.error("Refusing to run with both --apply and --dry-run.");
  process.exit(1);
}

const connectionString =
  process.env.DATABASE_URL ?? process.env.SUPABASE_DB_URL ?? "";

if (!connectionString) {
  console.error(
    "DATABASE_URL (or SUPABASE_DB_URL) is required. Use the Supabase Postgres connection string."
  );
  process.exit(1);
}

const ident = (value: string) => `"${value.replace(/"/g, '""')}"`;
const qualified = (schema: string, table: string) =>
  `${ident(schema)}.${ident(table)}`;

type Row = Record<string, unknown> & { id: string };
type CustomerRow = Row & {
  business_id: string;
  name: string | null;
  phone: string | null;
  phone_normalized: string | null;
  created_at: Date | string;
};

type CustomerStats = {
  conversation_count: number;
  last_message_at: Date | null;
  order_count: number;
  sensitive_order_count: number;
};

type Fk = {
  schema: string;
  table: string;
  column: string;
  pk: string[];
};

type RepointRow = { fk: Fk; row: Row };

type GroupPlan = {
  businessId: string;
  phoneNormalized: string;
  rows: CustomerRow[];
  stats: Map<string, CustomerStats>;
  review: boolean;
  reviewReason?: string;
  survivor?: CustomerRow;
  survivorReason?: string;
  nameChange?: { from: string | null; to: string };
  nonSurvivors: CustomerRow[];
  repoints: RepointRow[];
  repointCountsByNonSurvivor: Record<string, Record<string, number>>;
};

function timeValue(value: Date | string | null | undefined): number {
  if (value == null) return 0;
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

function fmtTime(value: Date | string | null | undefined): string {
  if (value == null) return "(null)";
  return value instanceof Date ? value.toISOString() : String(value);
}

function nameRank(row: CustomerRow): number {
  return row.name && row.name.trim() !== "" ? 1 : 0;
}

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return `'${value.toISOString()}'`;
  if (typeof value === "object") {
    return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

function chooseSurvivor(
  rows: CustomerRow[],
  stats: Map<string, CustomerStats>
): { row: CustomerRow; reason: string } {
  const withTimestamp = rows
    .map((row) => ({
      row,
      ts: stats.get(row.id)?.last_message_at ?? null,
    }))
    .filter((x) => x.ts != null);

  if (withTimestamp.length > 0) {
    withTimestamp.sort(
      (a, b) =>
        timeValue(b.ts) - timeValue(a.ts) ||
        nameRank(b.row) - nameRank(a.row) ||
        String(a.row.id).localeCompare(String(b.row.id))
    );
    const top = withTimestamp[0];
    const ties = withTimestamp.filter(
      (x) =>
        timeValue(x.ts) === timeValue(top.ts) &&
        nameRank(x.row) === nameRank(top.row)
    );
    return {
      row: top.row,
      reason:
        `most recent conversations.last_message_at (${fmtTime(top.ts)})` +
        (ties.length > 1 ? "; tie-break: smallest id" : ""),
    };
  }

  const sorted = rows.slice().sort(
    (a, b) =>
      timeValue(a.created_at) - timeValue(b.created_at) ||
      nameRank(b) - nameRank(a) ||
      String(a.id).localeCompare(String(b.id))
  );
  const top = sorted[0];
  const ties = sorted.filter(
    (r) =>
      timeValue(r.created_at) === timeValue(top.created_at) &&
      nameRank(r) === nameRank(top)
  );
  return {
    row: top,
    reason:
      `no usable conversation timestamp; oldest account (${fmtTime(top.created_at)})` +
      (ties.length > 1 ? "; tie-break: smallest id" : ""),
  };
}

async function discoverForeignKeys(client: Client): Promise<Fk[]> {
  const res = await client.query<{
    schema: string;
    table: string;
    column: string;
  }>(`
    select n.nspname as schema,
           c.relname as table,
           a.attname as column
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a
      on a.attrelid = con.conrelid and a.attnum = any(con.conkey)
    where con.contype = 'f'
      and con.confrelid = 'public.customers'::regclass
    order by n.nspname, c.relname, a.attname
  `);

  const fks: Fk[] = [];
  for (const row of res.rows) {
    const pkRes = await client.query<{ attname: string }>(
      `
        select a.attname
        from pg_index i
        join pg_attribute a
          on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
        where i.indrelid = $1::regclass
          and i.indisprimary
        order by array_position(i.indkey, a.attnum)
      `,
      [`${row.schema}.${row.table}`]
    );
    const pk = pkRes.rows.map((r) => r.attname);
    if (pk.length === 0) {
      throw new Error(
        `FK table ${row.schema}.${row.table} has no primary key; refusing to build a non-reversible plan.`
      );
    }
    fks.push({ schema: row.schema, table: row.table, column: row.column, pk });
  }
  return fks;
}

async function loadStats(
  client: Client,
  ids: string[]
): Promise<Map<string, CustomerStats>> {
  const res = await client.query<{
    id: string;
    conversation_count: number;
    last_message_at: Date | null;
    order_count: number;
    sensitive_order_count: number;
  }>(
    `
      select c.id,
             (select count(*)::int from public.conversations v where v.customer_id = c.id) as conversation_count,
             (select max(v.last_message_at) from public.conversations v where v.customer_id = c.id) as last_message_at,
             (select count(*)::int from public.orders o where o.customer_id = c.id) as order_count,
             (select count(*)::int from public.orders o
               where o.customer_id = c.id and o.status in ('approved','paid')) as sensitive_order_count
      from public.customers c
      where c.id = any($1::uuid[])
    `,
    [ids]
  );

  return new Map(
    res.rows.map((r) => [
      r.id,
      {
        conversation_count: Number(r.conversation_count),
        last_message_at: r.last_message_at,
        order_count: Number(r.order_count),
        sensitive_order_count: Number(r.sensitive_order_count),
      },
    ])
  );
}

async function loadFkRows(
  client: Client,
  fks: Fk[],
  ids: string[]
): Promise<RepointRow[]> {
  const out: RepointRow[] = [];
  for (const fk of fks) {
    const res = await client.query<Row>(
      `select * from ${qualified(fk.schema, fk.table)} where ${ident(fk.column)} = any($1::uuid[])`,
      [ids]
    );
    for (const row of res.rows) out.push({ fk, row });
  }
  return out;
}

async function countRepointsByNonSurvivor(
  client: Client,
  fks: Fk[],
  nonSurvivorIds: string[]
): Promise<Record<string, Record<string, number>>> {
  const out: Record<string, Record<string, number>> = {};
  for (const id of nonSurvivorIds) out[id] = {};

  for (const fk of fks) {
    const res = await client.query<{ id: string; n: number }>(
      `select ${ident(fk.column)}::text as id, count(*)::int as n
       from ${qualified(fk.schema, fk.table)}
       where ${ident(fk.column)} = any($1::uuid[])
       group by 1`,
      [nonSurvivorIds]
    );
    const key = `${fk.schema}.${fk.table}.${fk.column}`;
    for (const row of res.rows) {
      if (out[row.id]) out[row.id][key] = Number(row.n);
    }
  }
  return out;
}

function buildRollbackSql(
  customersToDelete: CustomerRow[],
  customersToUpdate: Array<{ row: CustomerRow; oldName: string | null }>,
  repoints: RepointRow[]
): string {
  const lines: string[] = [
    "-- Rollback for customer dedupe.",
    "-- Generated before the apply transaction. Run with psql -f.",
    "-- WARNING: contains customer PII. Store securely and delete after use.",
    "begin;",
    "",
  ];

  for (const row of customersToDelete) {
    const cols = Object.keys(row);
    lines.push(
      `insert into public.customers (${cols.map(ident).join(", ")}) values (${cols
        .map((c) => sqlLiteral(row[c]))
        .join(", ")});`
    );
  }
  if (customersToDelete.length > 0) lines.push("");

  for (const { row, oldName } of customersToUpdate) {
    lines.push(
      `update public.customers set name = ${sqlLiteral(oldName)} where id = ${sqlLiteral(
        row.id
      )};`
    );
  }
  if (customersToUpdate.length > 0) lines.push("");

  for (const { fk, row } of repoints) {
    const where = fk.pk
      .map((pk) => `${ident(pk)} = ${sqlLiteral(row[pk])}`)
      .join(" and ");
    lines.push(
      `update ${qualified(fk.schema, fk.table)} set ${ident(fk.column)} = ${sqlLiteral(
        row[fk.column]
      )} where ${where};`
    );
  }

  lines.push("", "commit;", "");
  return lines.join("\n");
}

async function main() {
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    // ADAPT: Supabase requires TLS. Set PGSSLMODE=disable only for a local proxy.
    ssl:
      process.env.PGSSLMODE === "disable"
        ? false
        : { rejectUnauthorized: false },
  });

  await client.connect();

  try {
    const fks = await discoverForeignKeys(client);
    console.log(
      `${APPLY ? "APPLY MODE — changes will be committed." : "DRY RUN — no changes made."}`
    );
    console.log(
      `Discovered ${fks.length} FK(s) to public.customers: ` +
        fks.map((f) => `${f.schema}.${f.table}.${f.column}`).join(", ")
    );

    const emptyRes = await client.query<{ n: number }>(`
      select count(*)::int as n
      from public.customers
      where phone_normalized is null or phone_normalized = ''
    `);
    console.log(
      `Skipping ${Number(emptyRes.rows[0]?.n ?? 0)} customer(s) with empty phone_normalized (out of scope for phone matching).`
    );

    // Informational only. Phone matching is per business_id, so the same phone
    // in different tenants is legal and must never be merged across tenants.
    const crossRes = await client.query<{
      phone_normalized: string;
      tenants: number;
    }>(`
      select phone_normalized, count(distinct business_id)::int as tenants
      from public.customers
      where phone_normalized is not null and phone_normalized <> ''
      group by phone_normalized
      having count(distinct business_id) > 1
      order by tenants desc
    `);
    if (crossRes.rows.length > 0) {
      console.log(
        `Note: ${crossRes.rows.length} normalized phone(s) appear in multiple tenants. They are not merged; grouping is per business_id.`
      );
      for (const r of crossRes.rows) {
        console.log(
          `  phone_normalized=${r.phone_normalized} tenants=${r.tenants}`
        );
      }
    }

    const groupsRes = await client.query<{
      business_id: string;
      phone_normalized: string;
    }>(`
      select business_id, phone_normalized
      from public.customers
      where phone_normalized is not null and phone_normalized <> ''
      group by business_id, phone_normalized
      having count(*) > 1
      order by business_id, phone_normalized
    `);

    const plans: GroupPlan[] = [];

    for (const g of groupsRes.rows) {
      const rowsRes = await client.query<CustomerRow>(
        `select * from public.customers
         where business_id = $1 and phone_normalized = $2
         order by created_at asc, id asc`,
        [g.business_id, g.phone_normalized]
      );
      const rows = rowsRes.rows;
      const stats = await loadStats(
        client,
        rows.map((r) => r.id)
      );

      const names = rows
        .map((r) => (r.name ?? "").trim())
        .filter((n) => n !== "");
      const distinctNames = [...new Set(names.map((n) => n.toLowerCase()))];
      const sensitive = rows.filter(
        (r) => (stats.get(r.id)?.sensitive_order_count ?? 0) > 0
      );

      const reasons: string[] = [];
      if (distinctNames.length > 1) {
        reasons.push(
          `names differ: ${names.map((n) => `'${n}'`).join(" vs ")}`
        );
      }
      if (sensitive.length > 0) {
        reasons.push(
          `approved/paid orders on ${sensitive
            .map((r) => `${r.id} (${r.name ?? "unnamed"})`)
            .join(", ")}`
        );
      }

      if (reasons.length > 0) {
        plans.push({
          businessId: g.business_id,
          phoneNormalized: g.phone_normalized,
          rows,
          stats,
          review: true,
          reviewReason: reasons.join("; "),
          nonSurvivors: [],
          repoints: [],
          repointCountsByNonSurvivor: {},
        });
        continue;
      }

      const { row: survivor, reason } = chooseSurvivor(rows, stats);
      const nonSurvivors = rows.filter((r) => r.id !== survivor.id);
      const bestNonSurvivorName = nonSurvivors
        .map((r) => (r.name ?? "").trim())
        .find((n) => n !== "");
      const newName =
        (!survivor.name || survivor.name.trim() === "") && bestNonSurvivorName
          ? bestNonSurvivorName
          : null;

      const nonIds = nonSurvivors.map((r) => r.id);
      const repoints = await loadFkRows(client, fks, nonIds);
      const repointCountsByNonSurvivor = await countRepointsByNonSurvivor(
        client,
        fks,
        nonIds
      );

      plans.push({
        businessId: g.business_id,
        phoneNormalized: g.phone_normalized,
        rows,
        stats,
        review: false,
        survivor,
        survivorReason: reason,
        nameChange: newName
          ? { from: survivor.name, to: newName }
          : undefined,
        nonSurvivors,
        repoints,
        repointCountsByNonSurvivor,
      });
    }

    const mergeable = plans.filter((p) => !p.review);
    const review = plans.filter((p) => p.review);

    console.log(`Duplicate groups found: ${plans.length}`);
    console.log(`  mergeable: ${mergeable.length}`);
    console.log(`  REVIEW MANUALLY: ${review.length}`);
    console.log("");

    for (const plan of plans) {
      console.log(
        `Group business_id=${plan.businessId} phone_normalized=${plan.phoneNormalized} rows=${plan.rows.length}`
      );
      if (plan.review) {
        console.log(`  REVIEW MANUALLY: ${plan.reviewReason}`);
        for (const row of plan.rows) {
          const s = plan.stats.get(row.id);
          console.log(
            `    - id=${row.id} name=${JSON.stringify(row.name)} phone=${JSON.stringify(
              row.phone
            )} conversations=${s?.conversation_count ?? 0} orders=${s?.order_count ?? 0}`
          );
        }
        console.log("");
        continue;
      }

      console.log(
        `  survivor: ${plan.survivor!.id} (${plan.survivorReason})`
      );
      if (plan.nameChange) {
        console.log(
          `  name preservation: ${JSON.stringify(plan.nameChange.from)} -> ${JSON.stringify(
            plan.nameChange.to
          )}`
        );
      }
      for (const non of plan.nonSurvivors) {
        const s = plan.stats.get(non.id);
        console.log(
          `  non-survivor: ${non.id} name=${JSON.stringify(non.name)} conversations=${
            s?.conversation_count ?? 0
          } orders=${s?.order_count ?? 0}`
        );
        console.log(
          `    re-point: ${JSON.stringify(
            plan.repointCountsByNonSurvivor[non.id] ?? {}
          )}`
        );
      }
      console.log("");
    }

    const totalRowsToDelete = mergeable.reduce(
      (n, p) => n + p.nonSurvivors.length,
      0
    );
    const totalRepoints = mergeable.reduce(
      (n, p) =>
        n +
        Object.values(p.repointCountsByNonSurvivor).reduce(
          (sum, counts) =>
            sum + Object.values(counts).reduce((a, b) => a + b, 0),
          0
        ),
      0
    );

    if (!APPLY) {
      console.log("Summary (DRY RUN):");
      console.log(`  groups merged (would): ${mergeable.length}`);
      console.log(`  groups skipped (manual review): ${review.length}`);
      console.log(`  rows deleted (would): ${totalRowsToDelete}`);
      console.log(`  dependent rows re-pointed (would): ${totalRepoints}`);
      console.log("  backup file: n/a (dry run)");
      console.log("  rollback file: n/a (dry run)");
      return;
    }

    if (mergeable.length === 0) {
      console.log("No mergeable groups. Nothing to apply.");
      console.log("");
      console.log("Summary (APPLY):");
      console.log("  groups merged: 0");
      console.log(`  groups skipped (manual review): ${review.length}`);
      console.log("  rows deleted: 0");
      console.log("  dependent rows re-pointed: 0");
      console.log("  backup file: n/a (no mergeable groups)");
      console.log("  rollback file: n/a (no mergeable groups)");
      return;
    }

    // -----------------------------------------------------------------------
    // Backup + rollback BEFORE any mutation.
    // -----------------------------------------------------------------------
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dir = process.env.DEDUPE_BACKUP_DIR || process.cwd();
    const backupPath = resolve(dir, `dedupe-customers-backup-${stamp}.json`);
    const rollbackPath = resolve(dir, `dedupe-customers-rollback-${stamp}.sql`);

    const customersToUpdate: Array<{
      row: CustomerRow;
      oldName: string | null;
    }> = mergeable
      .filter((p) => p.nameChange)
      .map((p) => ({ row: p.survivor!, oldName: p.survivor!.name }));

    const repointRows = mergeable.flatMap((p) => p.repoints);

    const backup = {
      generated_at: new Date().toISOString(),
      database: connectionString.replace(/:\/\/[^@]+@/, "://***@"),
      groups: plans.map((p) => ({
        business_id: p.businessId,
        phone_normalized: p.phoneNormalized,
        rows: p.rows.length,
        review: p.review,
        review_reason: p.reviewReason ?? null,
        survivor: p.survivor?.id ?? null,
        survivor_reason: p.survivorReason ?? null,
        non_survivors: p.nonSurvivors.map((r) => r.id),
      })),
      customers_to_delete: mergeable.flatMap((p) => p.nonSurvivors),
      customers_to_update: customersToUpdate.map((x) => x.row),
      repointed_rows: repointRows,
    };

    const rollbackSql = buildRollbackSql(
      backup.customers_to_delete as CustomerRow[],
      customersToUpdate,
      repointRows
    );

    try {
      writeFileSync(backupPath, JSON.stringify(backup, null, 2), {
        mode: 0o600,
      });
      writeFileSync(rollbackPath, rollbackSql, { mode: 0o600 });
    } catch (error) {
      console.error(
        `Could not write backup/rollback files. Aborting before mutation: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      process.exitCode = 1;
      return;
    }

    console.log(`Backup:   ${backupPath}`);
    console.log(`Rollback: ${rollbackPath}`);
    console.log("");
    console.log(`Rollback SQL (also saved to ${rollbackPath}):`);
    console.log(rollbackSql);
    console.log("");

    // -----------------------------------------------------------------------
    // One transaction for every re-point and delete.
    // -----------------------------------------------------------------------
    await client.query("begin");
    try {
      // Freeze writes to customers + every dependent table for the duration of
      // the re-point/delete transaction. Run in a maintenance window.
      const lockTargets = [
        ...new Set([
          "public.customers",
          ...fks.map((fk) => qualified(fk.schema, fk.table)),
        ]),
      ];
      await client.query(
        `lock table ${lockTargets.join(", ")} in share row exclusive mode`
      );

      // The plan was built before the transaction. If dependents changed since
      // then, abort rather than commit a backup that no longer matches.
      for (const plan of mergeable) {
        const ids = plan.nonSurvivors.map((r) => r.id);
        const current = await countRepointsByNonSurvivor(client, fks, ids);
        if (
          JSON.stringify(current) !==
          JSON.stringify(plan.repointCountsByNonSurvivor)
        ) {
          throw new Error(
            `Dependent rows changed since planning for ${plan.businessId}/${plan.phoneNormalized}; re-run the dry run.`
          );
        }
      }

      let rowsDeleted = 0;
      let repointsDone = 0;

      for (const plan of mergeable) {
        const survivorId = plan.survivor!.id;

        for (const non of plan.nonSurvivors) {
          for (const fk of fks) {
            const res = await client.query(
              `update ${qualified(fk.schema, fk.table)}
               set ${ident(fk.column)} = $1
               where ${ident(fk.column)} = $2`,
              [survivorId, non.id]
            );
            repointsDone += res.rowCount ?? 0;
          }

          // Delete only after verifying no FK still points at the non-survivor.
          for (const fk of fks) {
            const check = await client.query<{ n: number }>(
              `select count(*)::int as n from ${qualified(
                fk.schema,
                fk.table
              )} where ${ident(fk.column)} = $1`,
              [non.id]
            );
            if (Number(check.rows[0]?.n ?? 0) !== 0) {
              throw new Error(
                `Non-survivor ${non.id} still has dependent rows in ${fk.schema}.${fk.table}.${fk.column}; aborting.`
              );
            }
          }
        }

        if (plan.nameChange) {
          await client.query(
            `update public.customers set name = $1 where id = $2 and business_id = $3`,
            [plan.nameChange.to, survivorId, plan.businessId]
          );
        }

        for (const non of plan.nonSurvivors) {
          const del = await client.query(
            `delete from public.customers where id = $1 and business_id = $2`,
            [non.id, plan.businessId]
          );
          if (del.rowCount !== 1) {
            throw new Error(
              `Expected to delete one customer ${non.id}, deleted ${del.rowCount ?? 0}.`
            );
          }
          rowsDeleted += 1;
        }
      }

      await client.query("commit");

      console.log("Summary (APPLY):");
      console.log(`  groups merged: ${mergeable.length}`);
      console.log(`  groups skipped (manual review): ${review.length}`);
      console.log(`  rows deleted: ${rowsDeleted}`);
      console.log(`  dependent rows re-pointed: ${repointsDone}`);
      console.log(`  backup file: ${backupPath}`);
      console.log(`  rollback file: ${rollbackPath}`);
    } catch (error) {
      await client.query("rollback").catch(() => {});
      console.error(
        `APPLY FAILED and was rolled back: ${
          error instanceof Error ? error.message : String(error)
        }`
      );

      const remaining = await client.query<{
        business_id: string;
        phone_normalized: string;
        n: number;
      }>(`
        select business_id, phone_normalized, count(*)::int as n
        from public.customers
        where phone_normalized is not null and phone_normalized <> ''
        group by business_id, phone_normalized
        having count(*) > 1
        order by business_id, phone_normalized
      `);
      if (remaining.rows.length > 0) {
        console.error("Groups that still need attention:");
        for (const r of remaining.rows) {
          const plan = plans.find(
            (p) =>
              p.businessId === r.business_id &&
              p.phoneNormalized === r.phone_normalized
          );
          console.error(
            `  business_id=${r.business_id} phone_normalized=${r.phone_normalized} rows=${r.n}` +
              (plan?.review
                ? ` — REVIEW MANUALLY: ${plan.reviewReason}`
                : "")
          );
        }
      }
      console.error(
        `No changes committed. Backup: ${backupPath}. Rollback: ${rollbackPath}.`
      );
      process.exitCode = 1;
    }
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((error) => {
  console.error(
    `Fatal: ${error instanceof Error ? error.stack ?? error.message : String(error)}`
  );
  process.exitCode = 1;
});
