import type { NextConfig } from "next";

// Cache Components is off on purpose: every page reads live data from the local
// database, so the classic request-time rendering model is simpler and safer here.
const nextConfig: NextConfig = {
  cacheComponents: false,
  poweredByHeader: false,
  // The read-only online demo reads this bundled copy of the database (see src/lib/db/client.ts).
  outputFileTracingIncludes: {
    "/**": ["./prisma/demo/demo.sqlite"],
  },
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
