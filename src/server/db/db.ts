import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { initSchema } from "./schema";
import { seedDatabase } from "./seed";

let singleton: Database.Database | null = null;

function resolveDbPath(): string {
  const configured = process.env.KARIGAN_DB_PATH?.trim();
  if (configured) return configured;
  return path.resolve(process.cwd(), "data", "karigan.db");
}

export function createDatabase(filePath: string, now?: Date): Database.Database {
  if (filePath !== ":memory:") {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const db = new Database(filePath);
  initSchema(db);
  seedDatabase(db, now);
  return db;
}

export function getDb(): Database.Database {
  if (!singleton) {
    singleton = createDatabase(resolveDbPath());
  }
  return singleton;
}

export function closeDb(): void {
  if (singleton) {
    singleton.close();
    singleton = null;
  }
}
