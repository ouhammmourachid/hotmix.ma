import type { NextConfig } from "next";
import path from "path";

const isDev = process.env.NODE_ENV === "development";

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

// PocketBase (API, auth, realtime) and the uploaded files' CDN
const POCKETBASE_ORIGIN = originOf(process.env.NEXT_PUBLIC_POCKETBASE_URL) ?? "https://admin.hotmix.ma";
const FILES_ORIGIN = "https://files.hotmix.ma";

// Everything the store loads from other sites. Kept in one place so the Content-Security-Policy
// below stays in step when a new service is added.
const CSP_SOURCES = {
  script: ["https://connect.facebook.net", "https://us-assets.i.posthog.com"],
  connect: [
    POCKETBASE_ORIGIN,
    "https://us.i.posthog.com",
    "https://us-assets.i.posthog.com",
    "https://connect.facebook.net",
    "https://www.facebook.com",
  ],
  img: [
    FILES_ORIGIN,
    POCKETBASE_ORIGIN,
    "https://hotmix-files.s3.eu-north-1.amazonaws.com",
    "https://*.amazonaws.com",
    "https://flagcdn.com",
    "https://images.unsplash.com",
    "https://www.facebook.com",
  ],
  frame: ["https://www.facebook.com"],
};

// Report-Only for now (#51): Next.js and the Meta Pixel use inline scripts, so the policy
// allows 'unsafe-inline' and only reports scripts, requests and images from sites that
// aren't listed above. Watch the browser console (or add report-to) before enforcing it.
const contentSecurityPolicyReportOnly = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${CSP_SOURCES.script.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${CSP_SOURCES.img.join(" ")}`,
  "font-src 'self' data:",
  `connect-src 'self' ${CSP_SOURCES.connect.join(" ")}`,
  `frame-src 'self' ${CSP_SOURCES.frame.join(" ")}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "media-src 'self' blob:",
].join("; ");

// The parts that can't break the store are enforced now: only the site itself and
// PostHog (heatmaps, toolbar) can frame it, so checkout can't be clickjacked, and
// plugins and <base> tricks are blocked.
const enforcedPolicy = (frameAncestors: string) => [
  `frame-ancestors ${frameAncestors}`,
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");
const contentSecurityPolicy = enforcedPolicy("'self' https://us.posthog.com");
// Sign-in and checkout can't be framed at all, not even by PostHog
const strictContentSecurityPolicy = enforcedPolicy("'none'");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // HTTPS only for two years. Not includeSubDomains/preload: other hotmix.ma subdomains
  // would have to be HTTPS-only too, which this repo can't check.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  // No X-Frame-Options: it can't allow PostHog, and frame-ancestors above replaces it
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  // Not in development: the dev server's hot reload uses eval and websockets
  ...(isDev ? [] : [{ key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicyReportOnly }]),
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      // Later entries win for the same header
      ...["/login", "/login/:path*", "/sign-up", "/sign-up/:path*", "/checkout", "/checkout/:path*"].map((source) => ({
        source,
        headers: [{ key: "Content-Security-Policy", value: strictContentSecurityPolicy }],
      })),
    ];
  },
  trailingSlash: true,
  // Dev only: let Cloudflare quick tunnels (cloudflared --url) load dev assets / HMR
  allowedDevOrigins: ['*.trycloudflare.com'],
  images: {
    // Local dev (WSL): the optimizer can't fetch from S3 (DNS64 "private IP" / timeouts),
    // so let the browser load originals directly. Production still optimizes.
    unoptimized: process.env.NODE_ENV === 'development',
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'files.hotmix.ma',
      },
      {
        protocol: 'https',
        hostname: 'hotmix-files.s3.eu-north-1.amazonaws.com',
      },
      {
        // Wildcard to catch any other S3 bucket region variants
        protocol: 'https',
        hostname: '*.s3.*.amazonaws.com',
      },
    ],
    // Serve AVIF first (50% smaller), then WebP, then original
    formats: ['image/avif', 'image/webp'],
    // Tailored to product card sizes (sm: 160px, md: 320px, lg: 400px, xl: 500px)
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 64, 96, 128, 160, 256, 320, 400, 500],
    // Cache optimized images for 30 days (default is 60 seconds)
    minimumCacheTTL: 2592000,
  },
  // Allow importing JSON files for translations
  webpack(config) {
    config.module.rules.push({
      test: /\.json$/,
      type: 'json',
    });
    return config;
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
