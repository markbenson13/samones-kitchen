import fs from "node:fs";
import path from "node:path";
import { parse as parseEnv } from "dotenv";
import pg from "pg";

// Dev-only: copies the production database's data into the local dev
// database (Dev tools page). Server-side only — never import from a client
// component.
//
// Safety:
// - Only runs under `next dev` (assertDevOnly), and refuses when the source
//   and target are the same database.
// - Production is read inside a READ ONLY transaction, so it can't be changed.
// - The dev database is replaced inside one transaction: any failure rolls
//   back and leaves dev exactly as it was.
// - Copies only columns both databases have, so a dev schema that's ahead
//   of production (new migrations not deployed yet) still imports; new
//   columns get their defaults.

// Parents before children (foreign keys). User has no relations.
const DATA_TABLES = [
  "FoodItem",
  "Inventory",
  "DailyMenu",
  "Sale",
  "Order",
  "MarketCost",
  "Expense",
  "Saving",
] as const;
const USER_TABLE = "User";
const BATCH_SIZE = 500;

export function assertDevOnly() {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Importing production data is only available in local development.");
  }
}

// PRODUCTION_DATABASE_URL if set; otherwise the DATABASE_URL in the project's
// .env file (the production fallback, which .env.development overrides).
function productionUrl() {
  if (process.env.PRODUCTION_DATABASE_URL) return process.env.PRODUCTION_DATABASE_URL;
  const envFile = path.join(process.cwd(), ".env");
  if (fs.existsSync(envFile)) {
    const url = parseEnv(fs.readFileSync(envFile)).DATABASE_URL;
    if (url) return url;
  }
  throw new Error(
    "No production database found — set PRODUCTION_DATABASE_URL in .env.development, or DATABASE_URL in .env."
  );
}

function devUrl() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set for the dev database.");
  return url;
}

// Neon's pooled and direct hosts differ only by "-pooler"; compare the
// endpoint so pooled-vs-direct URLs of one database still count as the same.
function endpointOf(url: string) {
  const { hostname } = new URL(url);
  return hostname.replace("-pooler", "");
}

// For display: host only, never credentials.
export function describeDatabases() {
  const source = productionUrl();
  const target = devUrl();
  return { source: endpointOf(source), target: endpointOf(target) };
}

// Keep timestamps, dates and numerics as the exact text Postgres sent, so
// nothing is shifted by the local timezone or rounded on the way through.
const RAW_TEXT_TYPES = new Set([
  pg.types.builtins.TIMESTAMP,
  pg.types.builtins.TIMESTAMPTZ,
  pg.types.builtins.DATE,
  pg.types.builtins.NUMERIC,
]);
const rawTypes = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    RAW_TEXT_TYPES.has(oid)
      ? (value: string) => value
      : pg.types.getTypeParser(oid, format)) as typeof pg.types.getTypeParser,
};

function client(url: string) {
  return new pg.Client({ connectionString: url, types: rawTypes });
}

const quote = (identifier: string) => `"${identifier.replace(/"/g, '""')}"`;

async function columnsOf(db: pg.Client, schema: string, table: string) {
  const { rows } = await db.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
    [schema, table]
  );
  return rows.map((row) => row.column_name);
}

async function countRows(db: pg.Client, schema: string, tables: readonly string[]) {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const { rows } = await db.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM ${quote(schema)}.${quote(table)}`
    );
    counts[table] = rows[0].n;
  }
  return counts;
}

export type ImportPreview = {
  source: string;
  target: string;
  tables: { table: string; production: number; dev: number }[];
};

export async function previewProductionImport(): Promise<ImportPreview> {
  assertDevOnly();
  const { source, target } = describeDatabases();
  if (source === target) throw new Error("The production and dev databases are the same — refusing.");
  const tables = [...DATA_TABLES, USER_TABLE];
  const from = client(productionUrl());
  const to = client(devUrl());
  await Promise.all([from.connect(), to.connect()]);
  try {
    await from.query("BEGIN READ ONLY");
    const [production, dev] = await Promise.all([
      countRows(from, "public", tables),
      countRows(to, "public", tables),
    ]);
    await from.query("COMMIT");
    return {
      source,
      target,
      tables: tables.map((table) => ({ table, production: production[table], dev: dev[table] })),
    };
  } finally {
    await Promise.all([from.end(), to.end()]);
  }
}

// The copy itself, between two open connections. `targetSchema` exists so
// the logic can be tested against a scratch schema; the app always uses
// "public".
export async function copyTables(
  from: pg.Client,
  to: pg.Client,
  { includeUsers, targetSchema = "public" }: { includeUsers: boolean; targetSchema?: string }
) {
  const tables = includeUsers ? [...DATA_TABLES, USER_TABLE] : [...DATA_TABLES];
  const copied: Record<string, number> = {};

  await from.query("BEGIN READ ONLY");
  await to.query("BEGIN");
  try {
    await to.query(
      `TRUNCATE ${tables.map((t) => `${quote(targetSchema)}.${quote(t)}`).join(", ")} CASCADE`
    );
    for (const table of tables) {
      const targetColumns = new Set(await columnsOf(to, targetSchema, table));
      const columns = (await columnsOf(from, "public", table)).filter((c) => targetColumns.has(c));
      const columnList = columns.map(quote).join(", ");
      const { rows } = await from.query(`SELECT ${columnList} FROM "public".${quote(table)}`);
      for (let start = 0; start < rows.length; start += BATCH_SIZE) {
        const batch = rows.slice(start, start + BATCH_SIZE);
        const values: unknown[] = [];
        const tuples = batch.map((row) => {
          const placeholders = columns.map((column) => {
            values.push(row[column]);
            return `$${values.length}`;
          });
          return `(${placeholders.join(", ")})`;
        });
        await to.query(
          `INSERT INTO ${quote(targetSchema)}.${quote(table)} (${columnList}) VALUES ${tuples.join(", ")}`,
          values
        );
      }
      copied[table] = rows.length;
    }
    await to.query("COMMIT");
    await from.query("COMMIT");
  } catch (err) {
    await to.query("ROLLBACK").catch(() => {});
    await from.query("ROLLBACK").catch(() => {});
    throw err;
  }
  return copied;
}

export async function importProductionData({ includeUsers }: { includeUsers: boolean }) {
  assertDevOnly();
  const { source, target } = describeDatabases();
  if (source === target) throw new Error("The production and dev databases are the same — refusing.");
  const from = client(productionUrl());
  const to = client(devUrl());
  await Promise.all([from.connect(), to.connect()]);
  try {
    return await copyTables(from, to, { includeUsers });
  } finally {
    await Promise.all([from.end(), to.end()]);
  }
}
