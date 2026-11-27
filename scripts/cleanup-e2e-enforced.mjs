import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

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

const root = process.cwd();
const metaPath = path.join(root, ".e2e-enforced-db.json");
if (!fs.existsSync(metaPath)) {
  console.log("No e2e db metadata found");
  process.exit(0);
}
const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
const env = { ...parseEnvFile(path.join(root, ".env")), ...process.env };
const baseUrl = env.DATABASE_URL || meta.databaseUrl;
const adminUrl = withDbName(baseUrl, "postgres");
const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
await admin.$executeRawUnsafe(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${meta.dbName}' AND pid <> pg_backend_pid()`);
await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${meta.dbName}"`);
await admin.$disconnect();
fs.unlinkSync(metaPath);
console.log(`Dropped ${meta.dbName}`);
