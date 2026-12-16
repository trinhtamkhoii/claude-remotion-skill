/** Feature switch: payments turn on when STRIPE_SECRET_KEY is set in Vercel. */
export const config = {
  googleLogin: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  billing: Boolean(process.env.STRIPE_SECRET_KEY),
};

/** Same-site redirect target only (used by the Google login routes). */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export function originOf(req: Request): string {
  return process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
}

// Kept from production because lib/viewerRoute.ts (viewer sign-in helpers) still imports it.
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanEmail(v: unknown): string | null {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return EMAIL_RE.test(e) && e.length <= 254 ? e : null;
}
