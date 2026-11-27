import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/lib/access/types";
import { consumeRateLimit, resetRateLimit } from "@/lib/rate-limit";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function validateRuntimeAuthConfig() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.NODE_ENV === "development") return;
  if (process.env.PODWISE_AUTH_MODE !== "enforced") {
    throw new Error("PODWISE_AUTH_MODE=enforced is required outside local development.");
  }
  if (!process.env.AUTH_SECRET) {
    throw new Error("AUTH_SECRET is required outside local development.");
  }
}

validateRuntimeAuthConfig();

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60, // 8 hours
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const email = parsed.data.email.toLowerCase().trim();
        const accountLimit = Number(process.env.PODWISE_LOGIN_ACCOUNT_LIMIT || "10");
        const accountWindow = Number(process.env.PODWISE_LOGIN_WINDOW_MS || String(15 * 60 * 1000));
        const accountResult = await consumeRateLimit("login-account", email, accountLimit, accountWindow);
        if (!accountResult.allowed) return null;
        const user = await prisma.user.findUnique({ where: { email } });
        if (!user || !user.passwordHash || !user.isActive) return null;
        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return null;
        await resetRateLimit("login-account", email);
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          isActive: user.isActive,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as { id?: string; role?: Role; isActive?: boolean };
        if (u.id) token.id = u.id;
        if (u.role) token.role = u.role;
        if (typeof u.isActive === "boolean") token.isActive = u.isActive;
      }
      // Refresh role/active status periodically from DB for invalidation.
      if (token.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { id: true, role: true, isActive: true, name: true, email: true },
        });
        if (!dbUser || !dbUser.isActive) {
          token.disabled = true;
          return token;
        }
        token.role = dbUser.role;
        token.isActive = dbUser.isActive;
        token.name = dbUser.name;
        token.email = dbUser.email;
        token.disabled = false;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.id && token.role) {
        session.user.id = token.id as string;
        session.user.role = token.role as Role;
        session.user.isActive = Boolean(token.isActive);
        session.user.disabled = Boolean(token.disabled);
      }
      return session;
    },
  },
});
