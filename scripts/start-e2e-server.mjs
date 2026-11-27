import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { loadE2eMeta } from "./e2e-database.mjs";

const suite = process.argv[2];
const settings = {
  general: { port: 3000, distDir: ".next-e2e-general" },
  enforced: { port: 3002, distDir: ".next-e2e-enforced" },
}[suite];

if (!settings) {
  console.error("Usage: node scripts/start-e2e-server.mjs <general|enforced>");
  process.exit(2);
}

function ensurePortAvailable(port) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", (error) => {
      if (error.code === "EADDRINUSE") {
        reject(
          new Error(
            `Port ${port} is already in use. Stop only the Podwise process you started, or configure that process to use another port; E2E will not reuse or terminate it.`,
          ),
        );
        return;
      }
      reject(error);
    });
    probe.listen(port, "127.0.0.1", () => probe.close(resolve));
  });
}

let server;
try {
  const meta = loadE2eMeta(suite);
  await ensurePortAvailable(settings.port);
  const nextCli = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const baseURL = `http://127.0.0.1:${settings.port}`;
  server = spawn(
    process.execPath,
    [nextCli, "dev", "--hostname", "127.0.0.1", "--port", String(settings.port)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "development",
        PODWISE_AUTH_MODE: suite === "enforced" ? "enforced" : "open",
        AUTH_SECRET: process.env.AUTH_SECRET || randomBytes(32).toString("base64url"),
        AUTH_TRUST_HOST: "true",
        DATABASE_URL: meta.databaseUrl,
        DIRECT_URL: meta.directUrl,
        NEXT_PUBLIC_APP_URL: baseURL,
        PORT: String(settings.port),
        PODWISE_E2E_DIST_DIR: settings.distDir,
      },
      stdio: ["inherit", "pipe", "pipe"],
    },
  );
  let output = "";
  let expectedPortReported = false;
  const relay = (stream, destination) => {
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      destination.write(chunk);
      output = `${output}${chunk}`.slice(-8000);
      const local = output.match(/https?:\/\/(?:127\.0\.0\.1|localhost):(\d+)/);
      if (local) {
        const actualPort = Number(local[1]);
        if (actualPort !== settings.port) {
          console.error(
            `Next.js selected port ${actualPort} instead of required E2E port ${settings.port}. Resolve the port conflict manually; no other process was stopped.`,
          );
          server.kill();
        } else {
          expectedPortReported = true;
        }
      }
    });
  };
  relay(server.stdout, process.stdout);
  relay(server.stderr, process.stderr);

  server.on("error", (error) => {
    console.error(`Could not start the Podwise E2E Next.js server: ${error.message}`);
    process.exitCode = 1;
  });
  server.on("close", (code, signal) => {
    if (!expectedPortReported && code !== 0) {
      console.error(
        `Podwise E2E server stopped before confirming port ${settings.port}. If the output mentions a Next.js build/dev lock, stop the specific Podwise server that owns it or remove a stale lock only after verifying no server is using ${settings.distDir}. No process is automatically killed.`,
      );
      if (output.includes("lock")) {
        console.error("Next.js lock-related output was detected; inspect the preceding startup output.");
      }
    }
    process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1);
  });
  process.on("SIGINT", () => server.kill("SIGINT"));
  process.on("SIGTERM", () => server.kill("SIGTERM"));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
