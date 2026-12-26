import type { NextConfig } from "next";

const studioPages = ["", "/make", "/more", "/thanks", "/products", "/library", "/rules", "/plan", "/queue", "/results"];

const nextConfig: NextConfig = {
  // Static pages: the video product in public/app/, legal pages in public/feed/legal/. The API lives in app/api/.
  async rewrites() {
    // "/" is the video product. Only a Stripe return from an old purchase still opens the old feed, so the buyer gets what they paid for.
    const paid = { source: "/", has: [{ type: "query" as const, key: "paid" }], destination: "/feed/index.html" };
    return { beforeFiles: [paid, { source: "/api/:old(videos|guess|read)/:rest*", destination: "/closed" }, // the instant video maker is closed
 { source: "/", destination: "/app/index.html" }, { source: "/create", destination: "/app/create.html" }, { source: "/my", destination: "/app/create.html" }, { source: "/login", destination: "/app/create.html" }, ...studioPages.map((p) => ({ source: "/studio" + p, destination: "/studio/index.html" })), { source: "/studio/claim", destination: "/api/studio/s?a=claim" }], afterFiles: [], fallback: [] };
  },
  // Old page addresses (Stripe and Google link to these) point at the feed's legal pages.
  async redirects() {
    return [
      { source: "/privacy", destination: "/feed/legal/privacy.html", permanent: false },
      { source: "/terms", destination: "/feed/legal/terms.html", permanent: false },
      { source: "/refund", destination: "/feed/legal/terms.html", permanent: false },
      { source: "/contact", destination: "/feed/legal/help.html", permanent: false },
      // Old drama pages and the old offer are closed. Signed-in owners (cookie) and the owner sign-in link still open the studio.
      ...["/try", "/play", "/feed", "/feed/index.html"].map((source) => ({ source, destination: "/", permanent: false })),
      ...[...studioPages, "/index.html"].map((p) => ({ source: "/studio" + p, missing: [{ type: "query" as const, key: "owner" }, { type: "cookie" as const, key: "af_s" }], destination: "/", permanent: false })),
      { source: "/s/:slug", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
