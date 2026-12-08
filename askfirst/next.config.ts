import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Screenshots are resized in the browser, but allow some headroom.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // The home page is now the Cliffhanger drama feed (a static app in public/feed/).
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/feed/index.html" },
        // Show pages for search and link previews: /s/silent-wife -> public/feed/s/silent-wife.html
        { source: "/s/:slug", destination: "/feed/s/:slug.html" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
