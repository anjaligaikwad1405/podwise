import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assertDisposableDbName,
  assertLocalPostgresUrl,
  validateE2eMeta,
} from "./e2e-database.mjs";

describe("E2E database safety", () => {
  it("allows only loopback PostgreSQL URLs", () => {
    assert.doesNotThrow(() => assertLocalPostgresUrl("postgresql://user:pass@localhost:5432/podwise"));
    assert.doesNotThrow(() => assertLocalPostgresUrl("postgresql://user:pass@[::1]:5432/podwise"));
    assert.throws(() => assertLocalPostgresUrl("postgresql://user:pass@database.example:5432/podwise"), /local PostgreSQL host/);
    assert.throws(() => assertLocalPostgresUrl("mysql://user:pass@localhost:3306/podwise"), /must use PostgreSQL/);
  });

  it("accepts only generated disposable database names", () => {
    assert.doesNotThrow(() => assertDisposableDbName("podwise_e2e_0123456789abcdefabcd"));
    assert.throws(() => assertDisposableDbName("podwise"), /unsafe E2E database name/);
    assert.throws(() => assertDisposableDbName("podwise_e2e_test"), /unsafe E2E database name/);
  });

  it("requires setup ownership metadata and both URLs to target the tracked database", () => {
    const dbName = "podwise_e2e_0123456789abcdefabcd";
    const meta = {
      formatVersion: 1,
      createdBy: "podwise-e2e",
      suite: "enforced",
      dbName,
      databaseUrl: `postgresql://user:pass@localhost:5432/${dbName}`,
      directUrl: `postgresql://user:pass@localhost:5432/${dbName}`,
      ownerToken: "a".repeat(32),
    };
    assert.doesNotThrow(() => validateE2eMeta(meta, "enforced"));
    assert.throws(() => validateE2eMeta({ ...meta, ownerToken: "" }, "enforced"), /ownership token/);
    assert.throws(
      () => validateE2eMeta({ ...meta, directUrl: "postgresql://user:pass@localhost:5432/podwise" }, "enforced"),
      /does not target its tracked database/,
    );
    assert.throws(() => validateE2eMeta(meta, "general"), /ownership record/);
  });
});
