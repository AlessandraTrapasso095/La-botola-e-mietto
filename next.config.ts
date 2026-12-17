import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

const supabaseImageRemotePatterns = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? [
      {
        protocol: "https" as const,
        hostname: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname,
        pathname: "/storage/v1/object/public/product-images/**",
      },
    ]
  : [];

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co${
    isDevelopment
      ? " http://127.0.0.1:54321 http://localhost:54321 ws://127.0.0.1:54321 ws://localhost:54321"
      : ""
  }`,
  "media-src 'self'",
  "object-src 'none'",
  "script-src-attr 'none'",
  "frame-src 'none'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy,
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  {
    key: "Cross-Origin-Opener-Policy",
    value: "same-origin",
  },
  ...(!isDevelopment
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    unoptimized: true,
    formats: ["image/avif", "image/webp"],
    remotePatterns: supabaseImageRemotePatterns,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [
          {
            type: "host",
            value: "www.labotolaemietto.it",
          },
        ],
        destination: "https://labotolaemietto.it/:path*",
        permanent: true,
      },
      {
        source: "/marchio/the",
        destination: "/marchi",
        permanent: true,
      },
      {
        source: "/marchio/ballantine-s",
        destination: "/marchio/ballantines",
        permanent: true,
      },
      {
        source: "/marchio/crafter-s",
        destination: "/marchio/crafters",
        permanent: true,
      },
      {
        source: "/marchio/gosling-s",
        destination: "/marchio/goslings",
        permanent: true,
      },
      {
        source: "/marchio/glen",
        destination: "/marchio/the-glen-grant",
        permanent: true,
      },
      {
        source: "/marchio/glenlivet",
        destination: "/marchio/the-glenlivet",
        permanent: true,
      },
      {
        source: "/marchio/j-e-b-40",
        destination: "/marchio/j-b",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
