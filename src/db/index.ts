import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  drizzle as drizzlePglite,
  type PgliteDatabase,
} from "drizzle-orm/pglite";
import { count, eq } from "drizzle-orm";
import * as schema from "./schema";
import { SCHEMA_DDL_STATEMENTS } from "./migrate";
import { getDatabaseUrl, isPostgresUrl, shouldSeedDemoData } from "@/lib/env";
import { DEFAULT_FX_RULES, type FxRuleInput, toNumeric } from "@/lib/pricing";
import { hashPassword, syncAdminSessionStates } from "@/lib/auth";

export type AppDb = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;
export type DbDriver = "postgres" | "pglite";

interface DbGlobalState {
  db?: AppDb;
  driver?: DbDriver;
  pgPool?: Pool;
  pglite?: PGlite;
  readyPromise?: Promise<AppDb>;
  initializedUrl?: string;
}

const globalForDb = globalThis as unknown as {
  __casesiniDbState?: DbGlobalState;
};

function getState(): DbGlobalState {
  if (!globalForDb.__casesiniDbState) {
    globalForDb.__casesiniDbState = {};
  }
  return globalForDb.__casesiniDbState;
}

function resolvePgliteTarget(dbUrl: string): string | undefined {
  if (!dbUrl || dbUrl === "pglite://") {
    const dir = path.resolve(process.cwd(), ".pglite-data");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  const rest = dbUrl.replace(/^pglite:\/\//, "");
  if (rest === "memory" || rest === ":memory:") {
    return undefined; // in-memory PGlite
  }
  const target = path.isAbsolute(rest)
    ? rest
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), rest);
  fs.mkdirSync(target, { recursive: true });
  return target;
}

function initDriver(dbUrl: string): { db: AppDb; driver: DbDriver } {
  const state = getState();
  if (state.db && state.driver && state.initializedUrl === dbUrl) {
    return { db: state.db, driver: state.driver };
  }

  if (isPostgresUrl(dbUrl)) {
    const pool = new Pool({
      connectionString: dbUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 15_000,
    });
    pool.on("error", (err) => {
      console.error("[db/pg-pool] Unexpected idle client error:", err);
    });
    const db = drizzlePg(pool, { schema });
    state.pgPool = pool;
    state.pglite = undefined;
    state.db = db;
    state.driver = "postgres";
    state.initializedUrl = dbUrl;
    state.readyPromise = undefined;
    return { db, driver: "postgres" };
  }

  const dataDir = resolvePgliteTarget(dbUrl);
  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  const db = drizzlePglite(client, { schema });
  state.pglite = client;
  state.pgPool = undefined;
  state.db = db;
  state.driver = "pglite";
  state.initializedUrl = dbUrl;
  state.readyPromise = undefined;
  return { db, driver: "pglite" };
}

export function getDb(): AppDb {
  return initDriver(getDatabaseUrl()).db;
}

export function getDbDriver(): DbDriver {
  return initDriver(getDatabaseUrl()).driver;
}

async function execRaw(sqlStatement: string): Promise<void> {
  const state = getState();
  if (state.driver === "postgres" && state.pgPool) {
    await state.pgPool.query(sqlStatement);
    return;
  }
  if (state.driver === "pglite" && state.pglite) {
    await state.pglite.exec(sqlStatement);
    return;
  }
  throw new Error("Database driver is not initialized");
}

export async function runMigrations(): Promise<void> {
  initDriver(getDatabaseUrl());
  for (const statement of SCHEMA_DDL_STATEMENTS) {
    await execRaw(statement);
  }
}

export async function ensureDefaultFxRules(db: AppDb): Promise<schema.FxRuleRow> {
  const existing = await db
    .select()
    .from(schema.fxRules)
    .where(eq(schema.fxRules.is_active, true))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const row = {
    id: "fx_default",
    cny_to_thb: String(DEFAULT_FX_RULES.cny_to_thb),
    usd_to_thb: String(DEFAULT_FX_RULES.usd_to_thb),
    china_domestic_cny: String(DEFAULT_FX_RULES.china_domestic_cny),
    shipping_thb_per_kg: String(DEFAULT_FX_RULES.shipping_thb_per_kg),
    customs_vat_buffer_pct: String(DEFAULT_FX_RULES.customs_vat_buffer_pct),
    gateway_fee_buffer_pct: String(DEFAULT_FX_RULES.gateway_fee_buffer_pct),
    category_margins: DEFAULT_FX_RULES.category_margins,
    category_default_weights_g: DEFAULT_FX_RULES.category_default_weights_g,
    rounding_thb: DEFAULT_FX_RULES.rounding_thb,
    is_active: true,
    updated_at: new Date(),
  };

  await db
    .insert(schema.fxRules)
    .values(row)
    .onConflictDoNothing({ target: schema.fxRules.id });

  const [saved] = await db
    .select()
    .from(schema.fxRules)
    .where(eq(schema.fxRules.is_active, true))
    .limit(1);

  return saved ?? row;
}

export function fxRowToInput(row: schema.FxRuleRow): FxRuleInput {
  return {
    cny_to_thb: toNumeric(row.cny_to_thb, DEFAULT_FX_RULES.cny_to_thb),
    usd_to_thb: toNumeric(row.usd_to_thb, DEFAULT_FX_RULES.usd_to_thb),
    china_domestic_cny: toNumeric(
      row.china_domestic_cny,
      DEFAULT_FX_RULES.china_domestic_cny
    ),
    shipping_thb_per_kg: toNumeric(
      row.shipping_thb_per_kg,
      DEFAULT_FX_RULES.shipping_thb_per_kg
    ),
    customs_vat_buffer_pct: toNumeric(
      row.customs_vat_buffer_pct,
      DEFAULT_FX_RULES.customs_vat_buffer_pct
    ),
    gateway_fee_buffer_pct: toNumeric(
      row.gateway_fee_buffer_pct,
      DEFAULT_FX_RULES.gateway_fee_buffer_pct
    ),
    category_margins: {
      ...DEFAULT_FX_RULES.category_margins,
      ...(row.category_margins ?? {}),
    },
    category_default_weights_g: {
      ...DEFAULT_FX_RULES.category_default_weights_g,
      ...(row.category_default_weights_g ?? {}),
    },
    rounding_thb: row.rounding_thb === "nearest_10" ? "nearest_10" : "end_90",
  };
}

export async function ensureDefaultAdminUser(db: AppDb): Promise<void> {
  const [{ value }] = await db
    .select({ value: count() })
    .from(schema.adminUsers);
  if (Number(value) > 0) {
    return;
  }

  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  const isProd = process.env.NODE_ENV === "production";

  const email = envEmail || (!isProd ? "admin@casesini.skillhall.art" : "");
  const password = envPassword || (!isProd ? "Casesini@2026!" : "");

  if (!email || !password) {
    return;
  }

  const now = new Date();
  await db
    .insert(schema.adminUsers)
    .values({
      id: "admin_owner",
      email,
      name: "CASESINI Owner",
      password_hash: hashPassword(password),
      role: "owner",
      is_active: true,
      created_at: now,
      updated_at: now,
    })
    .onConflictDoNothing({ target: schema.adminUsers.email });
}

/**
 * Ensures schema DDL is applied, active FX rules exist, initial admin user is
 * seeded if empty (never overwriting existing passwords), and (on dev/pglite
 * when products table is empty and SEED_DEMO_DATA !== "false") seeds demo products.
 */
export async function ensureDbReady(): Promise<AppDb> {
  const dbUrl = getDatabaseUrl();
  const state = getState();

  if (state.readyPromise && state.initializedUrl === dbUrl) {
    return state.readyPromise;
  }

  const { db, driver } = initDriver(dbUrl);

  const initPromise = (async () => {
    for (const statement of SCHEMA_DDL_STATEMENTS) {
      await execRaw(statement);
    }

    await ensureDefaultFxRules(db);
    await ensureDefaultAdminUser(db);

    const adminStates = await db
      .select({
        id: schema.adminUsers.id,
        token_version: schema.adminUsers.token_version,
        is_active: schema.adminUsers.is_active,
      })
      .from(schema.adminUsers);
    syncAdminSessionStates(adminStates);

    const { seedDefaultContentData } = await import("@/lib/content/seed");
    await seedDefaultContentData(db);

    if (driver === "pglite" && shouldSeedDemoData()) {
      const [{ value }] = await db
        .select({ value: count() })
        .from(schema.products);
      if (Number(value) === 0) {
        const { seedDemoCatalog } = await import("./seed-data");
        await seedDemoCatalog(db);
      }
    }

    return db;
  })();

  state.readyPromise = initPromise;
  try {
    return await initPromise;
  } catch (err) {
    state.readyPromise = undefined;
    throw err;
  }
}

export async function closeDb(): Promise<void> {
  const state = getState();
  if (state.pgPool) {
    await state.pgPool.end();
  }
  if (state.pglite) {
    await state.pglite.close();
  }
  state.db = undefined;
  state.driver = undefined;
  state.pgPool = undefined;
  state.pglite = undefined;
  state.readyPromise = undefined;
  state.initializedUrl = undefined;
}
