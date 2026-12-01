import { setTimeout as wait } from "node:timers/promises";
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  randomUUID,
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

export const root = resolve(process.env.DATA_DIR || "data");
export const postgres = Boolean(process.env.DATABASE_URL);
if (process.env.K_SERVICE && !postgres)
  throw Error("Cloud Run requires DATABASE_URL.");
let sqlite, pool;
if (postgres) {
  const { default: pg } = await import("pg");
  const url = new URL(process.env.DATABASE_URL);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    if (url.protocol !== "postgresql:" && url.protocol !== "postgres:")
      throw Error("Invalid database protocol.");
    url.searchParams.set("sslmode", "verify-full");
  }
  pg.types.setTypeParser(20, (value) => {
    const n = Number(value);
    if (!Number.isSafeInteger(n))
      throw RangeError("Database integer outside safe range.");
    return n;
  });
  pool = new pg.Pool({
    connectionString: url.href,
    max: 4,
    connectionTimeoutMillis: 8000,
    query_timeout: 12000,
    idleTimeoutMillis: 10000,
    allowExitOnIdle: true,
  });
  pool.on("error", () => console.error("Idle PostgreSQL connection closed."));
} else {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  sqlite = new DatabaseSync(resolve(root, "dockiln.sqlite"));
  sqlite.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON");
  // Two services opening a new file can race the WAL mode transition even
  // with a busy timeout. Retry only the lock conflict before migrations run.
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      sqlite.exec("PRAGMA journal_mode=WAL");
      break;
    } catch (e) {
      if (e.errcode !== 5 || Date.now() >= deadline) throw e;
      await wait(50);
    }
  }
}
const context = new AsyncLocalStorage();
let pending = Promise.resolve();
// Async SQLite transactions must own their connection until their final await.
function exclusive(fn) {
  const result = pending.then(fn);
  pending = result.catch(() => {});
  return result;
}
export const db = {
  prepare(sql) {
    const pgSql = postgres
      ? (() => {
          let i = 0;
          return sql.replaceAll("?", () => "$" + ++i);
        })()
      : null;
    async function query(method, args) {
      if (postgres) {
        const result = await (context.getStore() || pool).query(pgSql, args);
        if (method === "all") return result.rows;
        if (method === "get") return result.rows[0];
        return { changes: result.rowCount };
      }
      const run = () => sqlite.prepare(sql)[method](...args);
      return context.getStore() ? run() : exclusive(run);
    }
    return Object.fromEntries(
      ["get", "all", "run"].map((method) => [
        method,
        (...args) => query(method, args),
      ]),
    );
  },
  close: () => (postgres ? pool.end() : sqlite.close()),
};
// Offline cutover uses a fixed table list and must exclude independent writers.
export async function lockImportTables(tables) {
  if (
    !postgres ||
    !context.getStore() ||
    !tables.every((t) => /^[a-z_]+$/.test(t))
  )
    throw Error("Invalid import lock.");
  await context
    .getStore()
    .query("LOCK TABLE " + tables.join(",") + " IN ACCESS EXCLUSIVE MODE");
}
export async function transaction(fn) {
  if (context.getStore()) throw Error("Nested database transaction.");
  if (!postgres)
    return exclusive(async () => {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const value = await context.run(sqlite, fn);
        sqlite.exec("COMMIT");
        return value;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Match the existing short SQLite write critical sections across instances.
    await client.query("SELECT pg_advisory_xact_lock(193527, 1)");
    const result = await context.run(client, fn);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
await transaction(async () => {
  const exec = (sql) =>
    postgres ? context.getStore().query(sql) : sqlite.exec(sql);
  const migrate = process.env.DB_AUTO_MIGRATE !== "false";
  if (migrate)
    await exec("CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)");
  const directory = new URL(
    postgres ? "./migrations/postgres/" : "./migrations/",
    import.meta.url,
  );
  for (const name of readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    if (await db.prepare("SELECT 1 FROM migrations WHERE name=?").get(name))
      continue;
    if (!migrate)
      throw Error("Apply pending DocKiln migrations before serving traffic.");
    await exec(readFileSync(new URL(name, directory), "utf8"));
    await db.prepare("INSERT INTO migrations VALUES(?)").run(name);
  }
});

export const id = randomUUID;
export const now = Date.now;
export const token = () => randomBytes(32).toString("base64url");
export const hash = (value) => createHash("sha256").update(value).digest("hex");
const derive = promisify(scrypt);
export async function passwordHash(value, salt = token()) {
  return salt + ":" + (await derive(value, salt, 64)).toString("hex");
}
export async function passwordMatches(value, stored) {
  const actual = await passwordHash(value, stored.split(":")[0]);
  return timingSafeEqual(Buffer.from(actual), Buffer.from(stored));
}
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
