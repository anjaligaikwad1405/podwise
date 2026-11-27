import type { NextConfig } from "next";

const e2eDistDir = process.env.PODWISE_E2E_DIST_DIR;
if (e2eDistDir && !/^\.next-e2e-(general|enforced)$/.test(e2eDistDir)) {
  throw new Error("PODWISE_E2E_DIST_DIR must be a dedicated Podwise E2E output directory.");
}

const nextConfig: NextConfig = {
  /* config options here */
  distDir: e2eDistDir ?? ".next",
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
