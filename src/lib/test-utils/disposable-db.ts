import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DB_PREFIX = "podwise_e2e_";
const OWNER_MARKER = "podwise-test:";

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const out: Record<string, string> = {};
  for (const raw of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function withDbName(connectionString: string, dbName: string): string {
  const url = new URL(connectionString);
  url.pathname = `/${dbName}`;
  return url.toString();
}

function assertLocalPostgresUrl(connectionString: string, key: string): void {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error(`${key} must be a valid PostgreSQL connection URL`);
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    throw new Error(`${key} must point to local loopback PostgreSQL; remote databases are not allowed in tests`);
  }
}

function assertDbName(dbName: string): void {
  if (!/^podwise_e2e_[a-f0-9]{20}$/.test(dbName)) {
    throw new Error("Refusing unsafe disposable test database name");
  }
}

function redact(text: string): string {
  return text.replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s/]+@/gi, "$1[redacted]@");
}

async function dropOwnedDatabase(adminUrl: string, dbName: string, ownerToken: string): Promise<void> {
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  try {
    const rows = await admin.$queryRaw<{ marker: string | null }[]>`
      SELECT shobj_description(oid, 'pg_database') AS marker
      FROM pg_database WHERE datname = ${dbName}
    `;
    if (!rows.length) return;
    if (rows[0].marker !== `${OWNER_MARKER}${ownerToken}`) {
      throw new Error(`Database ${dbName} lacks the matching test ownership marker; refusing to drop it`);
    }
    await admin.$queryRaw`
      SELECT pg_terminate_backend(pid)
      FROM pg_stat_activity
      WHERE datname = ${dbName} AND pid <> pg_backend_pid()
    `;
    await admin.$executeRawUnsafe(`DROP DATABASE "${dbName}"`);
  } finally {
    await admin.$disconnect();
  }
}

export async function createDisposableDb() {
  const root = process.cwd();
  const env = { ...parseEnvFile(path.join(root, ".env")), ...process.env };
  const baseUrl = env.DATABASE_URL;
  if (!baseUrl) throw new Error("DATABASE_URL is required for disposable DB integration tests");
  const directUrl = env.DIRECT_URL || baseUrl;
  assertLocalPostgresUrl(baseUrl, "DATABASE_URL");
  assertLocalPostgresUrl(directUrl, "DIRECT_URL");

  const dbName = `${DB_PREFIX}${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const ownerToken = randomUUID().replace(/-/g, "");
  assertDbName(dbName);
  const adminUrl = withDbName(baseUrl, "postgres");
  const testUrl = withDbName(baseUrl, dbName);
  const testDirectUrl = withDbName(directUrl, dbName);

  const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  try {
    const current = await admin.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    if (current[0]?.name !== "postgres") throw new Error("Could not connect to the local PostgreSQL maintenance database");
    const existing = await admin.$queryRaw<{ datname: string }[]>`SELECT datname FROM pg_database WHERE datname = ${dbName}`;
    if (existing.length) throw new Error("Generated test database name already exists");
    await admin.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
    await admin.$executeRawUnsafe(`COMMENT ON DATABASE "${dbName}" IS '${OWNER_MARKER}${ownerToken}'`);
  } finally {
    await admin.$disconnect();
  }

  const verifyTarget = async (url: string) => {
    const client = new PrismaClient({ datasources: { db: { url } } });
    try {
      const current = await client.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
      if (current[0]?.name !== dbName) throw new Error("Test connection did not resolve to its isolated database");
    } finally {
      await client.$disconnect();
    }
  };

  try {
    await verifyTarget(testUrl);
    await verifyTarget(testDirectUrl);
    const prismaCli = path.join(root, "node_modules", "prisma", "build", "index.js");
    const migration = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
      cwd: root,
      encoding: "utf8",
      env: { ...env, DATABASE_URL: testUrl, DIRECT_URL: testDirectUrl },
    });
    if (migration.error || migration.status !== 0) {
      const output = redact(`${migration.stdout || ""}\n${migration.stderr || ""}`).trim();
      throw new Error(`Disposable DB migration failed${migration.status == null ? "" : ` (exit ${migration.status})`}: ${output.slice(-4000)}`);
    }
  } catch (error) {
    await dropOwnedDatabase(adminUrl, dbName, ownerToken);
    throw error;
  }

  const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
  return {
    dbName,
    databaseUrl: testUrl,
    directUrl: testDirectUrl,
    prisma,
    async cleanup() {
      await prisma.$disconnect();
      await dropOwnedDatabase(adminUrl, dbName, ownerToken);
    },
  };
}
