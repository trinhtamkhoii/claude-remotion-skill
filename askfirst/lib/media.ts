/**
 * Where paid episodes really live. Kept out of the public catalog, so the feed only ever sees /api/play links.
 * Key "series:episode" -> file URL. Free episodes stay in public/feed/catalog.json as before.
 * TODO (scale): move to Cloudflare R2 with short-lived signed URLs.
 */
export const MEDIA: Record<string, string> = {
  // "silent-wife:4": "/feed/v/x/<random>.mp4",
};
