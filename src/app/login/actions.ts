"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { consumeRateLimit, getTrustedClientIp } from "@/lib/rate-limit";

export type LoginState = { ok: true } | { ok: false; error: string };

export async function loginAction(_prev: LoginState | null, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const callbackUrl = String(formData.get("callbackUrl") || "/dashboard");

  if (!email || !password) return { ok: false, error: "Email and password are required." };

  try {
    const ip = await getTrustedClientIp();
    const ipLimit = Number(process.env.PODWISE_LOGIN_IP_LIMIT || "30");
    const ipWindow = Number(process.env.PODWISE_LOGIN_WINDOW_MS || String(15 * 60 * 1000));
    const ipResult = await consumeRateLimit("login-ip", ip, ipLimit, ipWindow);
    if (!ipResult.allowed) {
      const retryAfter = ipResult.retryAfterSeconds;
      return { ok: false, error: `Too many sign-in attempts. Try again in ${retryAfter} seconds.` };
    }

    await signIn("credentials", {
      email,
      password,
      redirectTo: callbackUrl.startsWith("/") ? callbackUrl : "/dashboard",
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type === "CredentialsSignin") return { ok: false, error: "Invalid email or password." };
      return { ok: false, error: "Unable to sign in. Please try again." };
    }
    throw error; // Next.js redirect throws
  }
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}
