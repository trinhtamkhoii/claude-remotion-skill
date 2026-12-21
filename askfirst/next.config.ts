import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The whole site is the static feed app in public/feed/; the API lives in app/api/.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/feed/index.html" }, ...["", "/make", "/more", "/thanks", "/products", "/library", "/rules", "/plan", "/queue", "/results"].map((p) => ({ source: "/studio" + p, destination: "/studio/index.html" })), { source: "/try", destination: "/studio/index.html" }, { source: "/studio/claim", destination: "/api/studio/s?a=claim" }], afterFiles: [], fallback: [] };
  },
  // Old page addresses (Stripe and Google link to these) point at the feed's legal pages.
  async redirects() {
    return [
      { source: "/privacy", destination: "/feed/legal/privacy.html", permanent: false },
      { source: "/terms", destination: "/feed/legal/terms.html", permanent: false },
      { source: "/refund", destination: "/feed/legal/terms.html", permanent: false },
      { source: "/contact", destination: "/feed/legal/help.html", permanent: false },
      { source: "/s/:slug", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
