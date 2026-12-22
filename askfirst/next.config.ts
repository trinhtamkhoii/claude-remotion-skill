import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static pages: the video product in public/app/, the older drama feed in public/feed/. The API lives in app/api/.
  async rewrites() {
    // "/" is the video product. Old Part 2 links, share links and Stripe returns carry a query and still open the old feed.
    const old = ["p2", "paid", "g", "team", "fast"].map((key) => ({
      source: "/", has: [{ type: "query" as const, key }], destination: "/feed/index.html",
    }));
    return { beforeFiles: [...old, { source: "/", destination: "/app/index.html" }, { source: "/create", destination: "/app/create.html" }, { source: "/login", destination: "/app/create.html" }, { source: "/play", destination: "/feed/index.html" }, ...["", "/make", "/more", "/thanks", "/products", "/library", "/rules", "/plan", "/queue", "/results"].map((p) => ({ source: "/studio" + p, destination: "/studio/index.html" })), { source: "/studio/claim", destination: "/api/studio/s?a=claim" }], afterFiles: [], fallback: [] };
  },
  // Old page addresses (Stripe and Google link to these) point at the feed's legal pages.
  async redirects() {
    return [
      { source: "/privacy", destination: "/feed/legal/privacy.html", permanent: false },
      { source: "/terms", destination: "/feed/legal/terms.html", permanent: false },
      { source: "/refund", destination: "/feed/legal/terms.html", permanent: false },
      { source: "/contact", destination: "/feed/legal/help.html", permanent: false },
      { source: "/try", destination: "/", permanent: false },
      { source: "/s/:slug", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
