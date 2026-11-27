import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = "anjaligaikwad1405@gmail.com";
  const password = process.env.NEW_ADMIN_PASSWORD;

  if (!password || password.length < 12) {
    throw new Error("Password missing or shorter than 12 characters.");
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.user.update({
    where: { email },
    data: { passwordHash },
  });

  console.log("Admin password successfully updated.");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
