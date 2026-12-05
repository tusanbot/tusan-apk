import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // All current routes are generated at build time. The same static bundle
  // powers Cloudflare Pages and the fully offline Capacitor Android app.
  output: "export",
  trailingSlash: true,
  poweredByHeader: false
};

export default nextConfig;
