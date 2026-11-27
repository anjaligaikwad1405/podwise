import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DB_PREFIX = "podwise_e2e_";

function assertDisposableDbName(dbName) {
  if (!new RegExp(`^${DB_PREFIX}[a-z0-9]+$`).test(dbName)) {
    throw new Error(`Refusing to drop unsafe DB name: ${dbName}`);
  }
}

function assertUrlTargetsDb(urlStr, dbName) {
  const u = new URL(urlStr);
  const db = u.pathname.replace(/^\//, "").split("?")[0];
  if (db !== dbName) throw new Error(`Metadata URL does not target ${dbName}`);
}

function withDbName(connectionString, dbName) {
  const url = new URL(connectionString);
  url.pathname = `/${dbName}`;
  return url.toString();
}

const root = process.cwd();
const metaPath = path.join(root, ".e2e-enforced-db.json");
if (!fs.existsSync(metaPath)) {
  console.log("No .e2e-enforced-db.json found; nothing to clean up.");
  process.exit(0);
}

const meta = JSON.parse(fs.readFileSync(metaPath, "utf8").replace(/^\uFEFF/, ""));
if (!meta?.dbName || !meta?.databaseUrl) {
  throw new Error("Invalid e2e DB metadata; refusing cleanup.");
}
assertDisposableDbName(meta.dbName);
assertUrlTargetsDb(meta.databaseUrl, meta.dbName);
if (meta.directUrl) assertUrlTargetsDb(meta.directUrl, meta.dbName);

// Derive admin URL from the metadata DB URL (not from dev DATABASE_URL)
const adminUrl = withDbName(meta.databaseUrl, "postgres");

const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
try {
  const exists = await admin.$queryRawUnsafe(
    `SELECT 1 AS ok FROM pg_database WHERE datname = $1`,
    meta.dbName,
  );
  if (Array.isArray(exists) && exists.length > 0) {
    await admin.$executeRawUnsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${meta.dbName}' AND pid <> pg_backend_pid()`,
    );
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${meta.dbName}"`);
    console.log(`Dropped ${meta.dbName}`);
  } else {
    console.log(`Database ${meta.dbName} not found; removing metadata.`);
  }
} finally {
  await admin.$disconnect();
}
fs.unlinkSync(metaPath);
console.log("Removed .e2e-enforced-db.json");

