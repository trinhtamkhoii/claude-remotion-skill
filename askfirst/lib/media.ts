import media from "./media.json";

/**
 * Where paid episodes really live: "series:episode:branch" -> unguessable file URL.
 * Written by drama/v3/publish.py; kept out of the public catalog so the feed only sees /api/play links.
 * TODO (scale): move to Cloudflare R2 with short-lived signed URLs.
 */
export const MEDIA: Record<string, string> = media as Record<string, string>;
