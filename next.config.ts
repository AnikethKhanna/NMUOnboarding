import type { NextConfig } from "next";

// Cache Components is intentionally OFF. Every page in this app shows live,
// per-user Airtable data behind a sign-in, so the classic "dynamic by default"
// rendering model is simpler to reason about and maintain.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Old nav URLs, kept working for bookmarks (query strings are carried over).
  async redirects() {
    return [
      { source: "/settings/calendar", destination: "/calendar/google", permanent: false },
      { source: "/settings/workflow", destination: "/templates/workflow", permanent: false },
    ];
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
