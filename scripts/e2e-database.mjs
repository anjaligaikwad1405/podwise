import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DB_PREFIX = "podwise_e2e_";
const OWNER_MARKER = "podwise-e2e:";
const ROOT = process.cwd();

export function metadataPath(suite) {
  if (suite !== "general" && suite !== "enforced") {
    throw new Error(`Unknown E2E suite: ${suite}`);
  }
  return path.join(ROOT, `.e2e-${suite}-db.json`);
}

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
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

function databaseName(connectionString) {
  const url = new URL(connectionString);
  return decodeURIComponent(url.pathname.replace(/^\//, ""));
}

function withDatabaseName(connectionString, dbName) {
  const url = new URL(connectionString);
  url.pathname = `/${dbName}`;
  return url.toString();
}

export function assertLocalPostgresUrl(connectionString, key = "connection URL") {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error(`${key} must be a valid PostgreSQL connection URL.`);
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error(`${key} must use PostgreSQL.`);
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    throw new Error(
      `${key} must point to a local PostgreSQL host for E2E. Remote databases are not allowed; start the local PostgreSQL service and use its loopback URL.`,
    );
  }
}

export function assertDisposableDbName(dbName) {
  if (!/^podwise_e2e_[a-f0-9]{20}$/.test(dbName)) {
    throw new Error("Refusing unsafe E2E database name; expected podwise_e2e_ followed by 20 lowercase hex characters.");
  }
}

export function validateE2eMeta(meta, suite) {
  if (meta?.formatVersion !== 1 || meta?.createdBy !== "podwise-e2e" || meta?.suite !== suite) {
    throw new Error("E2E database metadata is missing its setup ownership record; refusing database operation.");
  }
  assertDisposableDbName(meta.dbName);
  if (!/^[a-f0-9]{32}$/.test(meta.ownerToken || "")) {
    throw new Error("E2E database metadata has an invalid ownership token; refusing database operation.");
  }
  for (const key of ["databaseUrl", "directUrl"]) {
    if (!meta[key]) throw new Error(`E2E database metadata is missing ${key}; refusing database operation.`);
    assertLocalPostgresUrl(meta[key], key);
    if (databaseName(meta[key]) !== meta.dbName) {
      throw new Error(`E2E database metadata ${key} does not target its tracked database.`);
    }
  }
}

export function loadE2eMeta(suite) {
  const filePath = metadataPath(suite);
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `Missing ${path.basename(filePath)}. Run \`npm run test:e2e:${suite}\` to create the isolated test database.`,
    );
  }
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error(`Refusing unsafe E2E metadata path: ${path.basename(filePath)} must be a regular file.`);
  }
  const meta = JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  validateE2eMeta(meta, suite);
  return meta;
}

function runNodeScript(scriptPath, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      output += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
  });
}

export function redactConnectionSecrets(output) {
  return output.replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s/]+@/gi, "$1[redacted]@");
}

async function verifyDatabaseTarget(connectionString, expectedName) {
  const client = new PrismaClient({ datasources: { db: { url: connectionString } } });
  try {
    const rows = await client.$queryRaw`SELECT current_database() AS name`;
    if (rows[0]?.name !== expectedName) {
      throw new Error(`Database URL resolved to ${rows[0]?.name ?? "an unknown database"}, not the expected isolated E2E database.`);
    }
  } finally {
    await client.$disconnect();
  }
}

export async function createE2eDatabase(suite) {
  const metaPath = metadataPath(suite);
  if (fs.existsSync(metaPath)) {
    throw new Error(
      `Found ${path.basename(metaPath)} from an earlier run. It is preserved for investigation; inspect it, then use \`npm run test:e2e:${suite}:cleanup\` before starting another run.`,
    );
  }

  const env = { ...parseEnvFile(path.join(ROOT, ".env")), ...process.env };
  const baseUrl = env.DATABASE_URL;
  const directBaseUrl = env.DIRECT_URL || baseUrl;
  if (!baseUrl || !directBaseUrl) {
    throw new Error("DATABASE_URL (and optionally DIRECT_URL) must be configured for local PostgreSQL E2E setup.");
  }
  assertLocalPostgresUrl(baseUrl, "DATABASE_URL");
  assertLocalPostgresUrl(directBaseUrl, "DIRECT_URL");
  if ([baseUrl, directBaseUrl].some((url) => new RegExp(`^${DB_PREFIX}`).test(databaseName(url)))) {
    throw new Error("DATABASE_URL and DIRECT_URL must not point to an existing E2E database.");
  }

  const dbName = `${DB_PREFIX}${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const ownerToken = randomUUID().replace(/-/g, "");
  const databaseUrl = withDatabaseName(baseUrl, dbName);
  const directUrl = withDatabaseName(directBaseUrl, dbName);
  const meta = {
    formatVersion: 1,
    createdBy: "podwise-e2e",
    suite,
    dbName,
    databaseUrl,
    directUrl,
    ownerToken,
    createdAt: new Date().toISOString(),
  };
  validateE2eMeta(meta, suite);

  const maintenanceUrl = withDatabaseName(baseUrl, "postgres");
  const admin = new PrismaClient({ datasources: { db: { url: maintenanceUrl } } });
  try {
    const rows = await admin.$queryRaw`SELECT current_database() AS name`;
    if (rows[0]?.name !== "postgres") {
      throw new Error("E2E setup could not connect to the local PostgreSQL maintenance database.");
    }
    const existing = await admin.$queryRaw`SELECT 1 FROM pg_database WHERE datname = ${dbName}`;
    if (existing.length) throw new Error("Generated E2E database name already exists; retry setup.");

    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), { flag: "wx", mode: 0o600 });
    await admin.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
    await admin.$executeRawUnsafe(
      `COMMENT ON DATABASE "${dbName}" IS '${OWNER_MARKER}${ownerToken}'`,
    );
  } finally {
    await admin.$disconnect();
  }

  await verifyDatabaseTarget(databaseUrl, dbName);
  await verifyDatabaseTarget(directUrl, dbName);

  const childEnv = {
    ...env,
    DATABASE_URL: databaseUrl,
    DIRECT_URL: directUrl,
    NODE_ENV: "development",
  };
  const prismaCli = path.join(ROOT, "node_modules", "prisma", "build", "index.js");
  const migration = await runNodeScript(prismaCli, ["migrate", "deploy"], childEnv);
  if (migration.code !== 0) {
    throw new Error(
      `E2E migrations failed with exit code ${migration.code}. The tracked database was preserved. ${redactConnectionSecrets(migration.output).slice(-6000)}`,
    );
  }

  const seedCli = path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
  const seed = await runNodeScript(seedCli, [path.join(ROOT, "prisma", "seed.ts")], childEnv);
  if (seed.code !== 0) {
    throw new Error(
      `E2E seed failed with exit code ${seed.code}. The tracked database was preserved. ${redactConnectionSecrets(seed.output).slice(-6000)}`,
    );
  }

  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const passwordHash = await (await import("bcryptjs")).default.hash("TestPassword123!", 10);
    await prisma.user.createMany({
      data: [
        { id: "u_admin", name: "Admin User", email: "admin@podwise.test", passwordHash, role: "ADMIN", isActive: true },
        { id: "u_manager", name: "Manager User", email: "manager@podwise.test", passwordHash, role: "MANAGER", isActive: true },
        { id: "u_viewer", name: "Viewer User", email: "viewer@podwise.test", passwordHash, role: "VIEWER", isActive: true },
        { id: "u_inactive", name: "Inactive User", email: "inactive@podwise.test", passwordHash, role: "VIEWER", isActive: false },
      ],
    });
    await prisma.roster.createMany({
      data: [
        { id: "r1", name: "Test Roster", month: 12, year: 2026, status: "DRAFT" },
        { id: "r_admin", name: "Admin E2E Roster", month: 1, year: 2027, status: "DRAFT" },
        { id: "r_manager", name: "Manager E2E Roster", month: 2, year: 2027, status: "DRAFT" },
      ],
    });
  } finally {
    await prisma.$disconnect();
  }

  console.log(`Created isolated ${suite} E2E database ${dbName}; metadata is stored in ${path.basename(metaPath)}.`);
  return meta;
}

export async function cleanupE2eDatabase(suite) {
  const metaPath = metadataPath(suite);
  if (!fs.existsSync(metaPath)) {
    console.log(`No tracked ${suite} E2E database metadata found; nothing to clean up.`);
    return;
  }
  const meta = loadE2eMeta(suite);
  const maintenanceUrl = withDatabaseName(meta.databaseUrl, "postgres");
  const admin = new PrismaClient({ datasources: { db: { url: maintenanceUrl } } });
  try {
    const rows = await admin.$queryRaw`
      SELECT shobj_description(oid, 'pg_database') AS marker
      FROM pg_database WHERE datname = ${meta.dbName}
    `;
    if (!rows.length) {
      fs.unlinkSync(metaPath);
      console.log(`Tracked ${suite} E2E database was already absent; removed its metadata.`);
      return;
    }
    if (rows[0].marker !== `${OWNER_MARKER}${meta.ownerToken}`) {
      throw new Error(
        `Database ${meta.dbName} does not carry this setup's ownership marker. Refusing to drop it; metadata was preserved.`,
      );
    }
    await admin.$queryRaw`
      SELECT pg_terminate_backend(pid)
      FROM pg_stat_activity
      WHERE datname = ${meta.dbName} AND pid <> pg_backend_pid()
    `;
    await admin.$executeRawUnsafe(`DROP DATABASE "${meta.dbName}"`);
  } finally {
    await admin.$disconnect();
  }
  fs.unlinkSync(metaPath);
  console.log(`Dropped tracked ${suite} E2E database ${meta.dbName} and removed its metadata.`);
}
