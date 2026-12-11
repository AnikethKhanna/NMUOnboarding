import type { NextConfig } from "next";

// Cache Components is intentionally OFF. Every page in this app shows live,
// per-user Airtable data behind a sign-in, so the classic "dynamic by default"
// rendering model is simpler to reason about and maintain.
const SECURITY_HEADERS = [
  // Only ever load this site over HTTPS for the next 2 years (browsers ignore it over plain http).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Don't guess file types (stops a downloaded file being run as a script).
  { key: "X-Content-Type-Options", value: "nosniff" },
  // No framing by other sites (clickjacking). The CSP's frame-ancestors does the same for modern browsers.
  { key: "X-Frame-Options", value: "DENY" },
  // Send only the site's origin to other sites, never full URLs (which contain project/task IDs and filters).
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app needs none of these browser features.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  // Keep other sites' windows from scripting ours.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Security headers on every response (OWASP A02 Security Misconfiguration).
  // The Content-Security-Policy for pages is added per request in src/proxy.ts (it needs a nonce).
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      {
        // API routes return data, never pages: lock them down completely.
        source: "/api/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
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
