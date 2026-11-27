import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

export type RateLimitResult = {
  allowed: boolean;
  count: number;
  limit: number;
  retryAfterSeconds: number;
  resetAt: Date;
};

export function hashRateLimitIdentifier(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

export async function getTrustedClientIp(): Promise<string> {
  if (process.env.RATE_LIMIT_TRUST_PROXY !== "true") return "untrusted-local";
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (!forwarded) return "unknown";
  const first = forwarded.split(",")[0]?.trim();
  return first && first.length <= 64 ? first : "unknown";
}

export async function consumeRateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowMs);
  const key = hashRateLimitIdentifier(identifier);

  const rows = await prisma.$queryRaw<Array<{ count: number; expiresAt: Date }>>`
    INSERT INTO "RateLimitRecord" ("scope", "key", "count", "windowStart", "expiresAt", "updatedAt")
    VALUES (${scope}, ${key}, 1, ${now}, ${expiresAt}, ${now})
    ON CONFLICT ("scope", "key") DO UPDATE SET
      "count" = CASE
        WHEN "RateLimitRecord"."expiresAt" <= ${now} THEN 1
        ELSE "RateLimitRecord"."count" + 1
      END,
      "windowStart" = CASE
        WHEN "RateLimitRecord"."expiresAt" <= ${now} THEN ${now}
        ELSE "RateLimitRecord"."windowStart"
      END,
      "expiresAt" = CASE
        WHEN "RateLimitRecord"."expiresAt" <= ${now} THEN ${expiresAt}
        ELSE "RateLimitRecord"."expiresAt"
      END,
      "updatedAt" = ${now}
    RETURNING "count", "expiresAt"
  `;

  await cleanupExpiredRateLimits();

  const row = rows[0];
  const count = Number(row?.count ?? 1);
  const resetAt = row?.expiresAt instanceof Date ? row.expiresAt : expiresAt;
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));
  return { allowed: count <= limit, count, limit, retryAfterSeconds, resetAt };
}

export async function cleanupExpiredRateLimits(): Promise<void> {
  await prisma.rateLimitRecord.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
}

export async function resetRateLimit(scope: string, identifier: string): Promise<void> {
  await prisma.rateLimitRecord.deleteMany({
    where: { scope, key: hashRateLimitIdentifier(identifier) },
  });
}

