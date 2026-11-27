import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const out: Record<string, string> = {};
  for (const raw of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}

function withDbName(connectionString: string, dbName: string): string {
  const url = new URL(connectionString);
  url.pathname = `/${dbName}`;
  return url.toString();
}

export async function createDisposableDb() {
  const root = process.cwd();
  const env = { ...parseEnvFile(path.join(root, ".env")), ...process.env };
  const baseUrl = env.DATABASE_URL;
  if (!baseUrl) throw new Error("DATABASE_URL is required for disposable DB integration tests");
  const directUrl = env.DIRECT_URL || baseUrl;

  const dbName = `podwise_test_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const adminUrl = withDbName(baseUrl, "postgres");
  const testUrl = withDbName(baseUrl, dbName);
  const testDirectUrl = withDbName(directUrl, dbName);

  const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.$disconnect();
  }

  execSync("npx prisma migrate deploy", {
    cwd: root,
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: testUrl, DIRECT_URL: testDirectUrl },
  });

  const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
  return {
    dbName,
    databaseUrl: testUrl,
    directUrl: testDirectUrl,
    prisma,
    async cleanup() {
      await prisma.$disconnect();
      const admin2 = new PrismaClient({ datasources: { db: { url: adminUrl } } });
      try {
        // terminate connections before drop
        await admin2.$executeRawUnsafe(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid()`,
        );
        await admin2.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}"`);
      } finally {
        await admin2.$disconnect();
      }
    },
  };
}

