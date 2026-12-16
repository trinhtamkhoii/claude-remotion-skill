import media from "./media.json";

/**
 * Part 2 clips: "story:branch" (the full clip) and "story:branch:teaser" (the 6 s teaser) -> file URL with an unguessable name.
 * Written by company/tools/p2_publish.py from the clips the lane studios deliver. The page only ever sees /api/play links.
 * Honest limit: anyone who learns a file URL can open it, so the names are random. TODO (scale): R2 with short-lived signed URLs.
 */
export const MEDIA: Record<string, string> = media as Record<string, string>;
