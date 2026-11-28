#!/usr/bin/env node
/**
 * Materialises a provider-matched Prisma schema.
 *
 * Prisma does not allow `provider = env(...)`, so the committed canonical schema
 * always declares `postgresql` (the production target). This script copies it to
 * `prisma/.runtime/schema.prisma` and switches the provider to `sqlite` when the
 * configured DATABASE_URL is a local file URL, which keeps zero-config local
 * development working while production stays on PostgreSQL.
 *
 * All Prisma commands in package.json point at the generated schema, so this file
 * is the single source of truth for the active provider.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();

function loadEnvFiles() {
  for (const file of [".env.local", ".env"]) {
    const full = path.join(root, file);
    if (!existsSync(full)) continue;
    try {
      if (typeof process.loadEnvFile === "function") {
        process.loadEnvFile(full);
        continue;
      }
    } catch {
      /* fall through to the manual parser */
    }
    for (const rawLine of readFileSync(full, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

loadEnvFiles();

const databaseUrl = process.env.DATABASE_URL ?? "";
const isSqlite = databaseUrl.startsWith("file:");
const provider = isSqlite ? "sqlite" : "postgresql";

const canonical = path.join(root, "prisma", "schema.prisma");
let schema = readFileSync(canonical, "utf8");

schema = schema.replace(/provider\s*=\s*"postgresql"/, `provider = "${provider}"`);

if (isSqlite) {
  // Resolve the file location from the repository root and inline it absolutely so
  // that the CLI and the generated client always agree on where the database lives.
  const relative = databaseUrl.replace(/^file:/, "").replace(/^\/+/, "");
  const absolute = path.resolve(root, relative).replace(/\\/g, "/");
  schema = schema.replace(/url\s*=\s*env\("DATABASE_URL"\)/, `url      = "file:${absolute}"`);
}

const outDir = path.join(root, "prisma", ".runtime");
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, "schema.prisma"), schema);

const label = isSqlite ? `SQLite (${databaseUrl})` : "PostgreSQL (DATABASE_URL)";
console.log(`[db] Prisma schema prepared for ${label}`);
if (!databaseUrl) {
  console.warn(
    "[db] DATABASE_URL is not set. Prisma will fail until it is configured in .env or the host environment."
  );
}
