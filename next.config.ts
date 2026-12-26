import type { NextConfig } from "next";

/**
 * Baseline security headers applied to every route.
 * A full Content-Security-Policy is deferred until third-party origins
 * (image CDNs, auth, storage) are known, so it can be written precisely.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self)",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  typedRoutes: true,
  // Next's own badge while developing. Its usual corner covers the Home tab on a phone.
  devIndicators: { position: "bottom-right" },
  async redirects() {
    // Movies & Shows was split into Movies and TV Shows (Stage 9).
    return [{ source: "/library/movies-shows", destination: "/library/movies", permanent: false }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
