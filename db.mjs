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
mkdirSync(root, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(resolve(root, "dockiln.sqlite"));
db.exec(
  "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON",
);
export function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = fn();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
transaction(() => {
  db.exec("CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)");
  const directory = new URL("./migrations/", import.meta.url);
  for (const name of readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    if (db.prepare("SELECT 1 FROM migrations WHERE name=?").get(name)) continue;
    db.exec(readFileSync(new URL(name, directory), "utf8"));
    db.prepare("INSERT INTO migrations VALUES(?)").run(name);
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
