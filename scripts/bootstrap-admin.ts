import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.toLowerCase().trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || "Administrator";

  if (!email || !password) {
    console.error("Missing BOOTSTRAP_ADMIN_EMAIL or BOOTSTRAP_ADMIN_PASSWORD environment variables.");
    process.exit(1);
  }
  if (password.length < 12) {
    console.error("BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters.");
    process.exit(1);
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.role === "ADMIN" && existing.isActive) {
      console.log(`Administrator ${email} is already provisioned; existing password was not changed.`);
      return;
    }
    console.error(
      `User ${email} already exists but is not an active administrator. Refusing to change role/password automatically.`,
    );
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: {
      email,
      name,
      passwordHash,
      role: "ADMIN",
      isActive: true,
      emailVerified: new Date(),
    },
    select: { id: true, email: true, name: true, role: true },
  });

  console.log("Admin user created:", { id: user.id, email: user.email, name: user.name, role: user.role });
}

main()
  .catch((e) => {
    console.error("Failed to bootstrap admin:", e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
