import type { NextConfig } from "next";
import legacyBrandPaths from "./brand/legacy-map.json" with { type: "json" };

const isDev = process.env.NODE_ENV === "development";
// The API serves data, uploaded images and videos from its own origin.
const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").origin;

// Directives that can't break the site: no plugins, no <base> hijacking, no
// framing by other sites. Enforced now.
const enforcedCsp = ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'"].join("; ");

// The full policy, reported (browser console) but not yet enforced. Once a
// click-through of the storefront, checkout and admin shows no violations,
// rename the header below to Content-Security-Policy.
//
// Inline scripts stay allowed: blocking them needs a per-request nonce,
// which would make every page dynamically rendered. CMS HTML is sanitized
// by the API instead; this policy still limits where scripts load from and
// where data can be sent.
const fullCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Admin media can point at external https images.
  `img-src 'self' data: blob: https: ${apiOrigin}`,
  `media-src 'self' blob: ${apiOrigin}`,
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin}${isDev ? " ws:" : ""}`,
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  // Railway runs the app from a container. Standalone output keeps the
  // production image small and includes only the files the Next server needs.
  output: "standalone",
  images: {
    // Serve modern formats; the JPEGs in public/images/brand are the fallback.
    formats: ["image/avif", "image/webp"],
    // No remote stock-photo hosts: only brand photography (and admin uploads,
    // which render unoptimised) appears on the site.
  },
  // Brand photos were renamed in the curation pass (brand/curation.json);
  // old URLs redirect to the new names.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Content-Security-Policy", value: enforcedCsp },
          { key: "Content-Security-Policy-Report-Only", value: fullCsp },
        ],
      },
    ];
  },
  async redirects() {
    return Object.entries(legacyBrandPaths as Record<string, string>).map(([source, destination]) => ({
      source,
      destination,
      permanent: true,
    }));
  },
};

export default nextConfig;
