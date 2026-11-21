import type { NextConfig } from "next";

// Cache Components is off on purpose: every page reads live data from the local
// database, so the classic request-time rendering model is simpler and safer here.
const nextConfig: NextConfig = {
  cacheComponents: false,
  poweredByHeader: false,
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
