import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { LoginForm } from "./login-form";

export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  await connection();
  const session = await auth();
  if (session?.user?.id && !session.user.disabled) {
    redirect("/dashboard");
  }
  const params = await searchParams;
  const callbackUrl = typeof params.callbackUrl === "string" && params.callbackUrl.startsWith("/") ? params.callbackUrl : "/dashboard";

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-100 px-4 dark:bg-[#0b1220]">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-[#0f1729]">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-900 text-lg font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">P</div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">Sign in to Podwise</h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">Workforce operations, intelligently coordinated.</p>
        </div>
        <LoginForm callbackUrl={callbackUrl} />
        <p className="mt-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
          Access is managed by your administrator. Contact an admin if you need an account.
        </p>
      </div>
    </div>
  );
}
