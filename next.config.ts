import type { NextConfig } from "next";

// The content policy is in src/proxy.ts, because it is different for every visit.
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(self), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
};

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Reads its own files while it runs, so it can't be bundled.
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: { "/transactions/statement/pdf": ["./src/assets/fonts/*.woff"] },
  // Room for one screenshot. Vercel takes at most 4.5 MB per request.
  experimental: { serverActions: { bodySizeLimit: 4_500_000 } },
  headers: async () => [
    {
      source: "/:path*",
      headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })),
    },
    // A new font file gets a new name.
    {
      source: "/fonts/:file*",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
  ],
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
