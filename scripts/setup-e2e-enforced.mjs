import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const DB_PREFIX = "podwise_e2e_";

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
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

function withDbName(connectionString, dbName) {
  const url = new URL(connectionString);
  url.pathname = `/${dbName}`;
  return url.toString();
}

function assertDisposableDbName(dbName) {
  if (!new RegExp(`^${DB_PREFIX}[a-z0-9]+$`).test(dbName)) {
    throw new Error(`Refusing unsafe DB name: ${dbName}`);
  }
}

function assertUrlTargetsDb(urlStr, dbName) {
  const u = new URL(urlStr);
  const db = u.pathname.replace(/^\//, "").split("?")[0];
  if (db !== dbName) throw new Error(`URL does not target disposable DB ${dbName}`);
}

const root = process.cwd();
const env = { ...parseEnvFile(path.join(root, ".env")), ...process.env };
const baseUrl = env.DATABASE_URL;
const directUrl = env.DIRECT_URL || baseUrl;
if (!baseUrl) throw new Error("DATABASE_URL required to create disposable e2e DB");
if (!directUrl) throw new Error("DIRECT_URL/DATABASE_URL required to create disposable e2e DB");

const dbName = `${DB_PREFIX}${randomUUID().replace(/-/g, "").slice(0, 20)}`;
assertDisposableDbName(dbName);

const adminUrl = withDbName(baseUrl, "postgres");
const testUrl = withDbName(baseUrl, dbName);
const testDirectUrl = withDbName(directUrl, dbName);
assertUrlTargetsDb(testUrl, dbName);
assertUrlTargetsDb(testDirectUrl, dbName);

// Safety: never operate on a non-disposable DB name
if (testUrl === baseUrl || testDirectUrl === directUrl) {
  throw new Error("Refusing to use base DATABASE_URL as e2e test database");
}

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
try {
  const passwordHash = await bcrypt.hash("TestPassword123!", 10);
  await prisma.user.createMany({
    data: [
      { id: "u_admin", name: "Admin User", email: "admin@podwise.test", passwordHash, role: "ADMIN", isActive: true },
      { id: "u_manager", name: "Manager User", email: "manager@podwise.test", passwordHash, role: "MANAGER", isActive: true },
      { id: "u_viewer", name: "Viewer User", email: "viewer@podwise.test", passwordHash, role: "VIEWER", isActive: true },
      { id: "u_inactive", name: "Inactive User", email: "inactive@podwise.test", passwordHash, role: "VIEWER", isActive: false },
    ],
  });

  // Minimal seed for smoke/RBAC flows
  await prisma.employee.create({ data: { id: "e1", employeeCode: "E1", firstName: "Test", lastName: "Employee", email: "e1@podwise.test", status: "ACTIVE" } });
  await prisma.brand.create({ data: { id: "b1", name: "TestBrand", slug: "testbrand", isActive: true } });
  await prisma.process.create({ data: { id: "p1", brandId: "b1", name: "TestProcess", isActive: true } });
  await prisma.employeeBrandAssignment.create({ data: { id: "eb1", employeeId: "e1", brandId: "b1", status: "ACTIVE" } });
  await prisma.employeeProcessAssignment.create({ data: { id: "ep1", employeeId: "e1", processId: "p1", status: "ACTIVE" } });
  await prisma.workingRule.create({ data: { id: "wr1", processId: "p1", dayOfWeek: "TUESDAY", isWorkingDay: true } });
  await prisma.coverageRequirement.create({ data: { id: "cr1", brandId: "b1", processId: "p1", dayOfWeek: "TUESDAY", minEmployees: 1, isActive: true } });
  await prisma.roster.create({ data: { id: "r1", name: "Test Roster", month: 12, year: 2026, status: "DRAFT" } });
} finally {
  await prisma.$disconnect();
}

const meta = { dbName, databaseUrl: testUrl, directUrl: testDirectUrl, createdAt: new Date().toISOString() };
const metaPath = path.join(root, ".e2e-enforced-db.json");
fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
console.log(JSON.stringify({ ok: true, dbName, metaPath: ".e2e-enforced-db.json" }));
