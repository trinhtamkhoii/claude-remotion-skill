/** Which optional features are switched on, based on environment variables. */
export const config = {
  googleLogin: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  // Magic-link emails need Resend and a "from" address on a verified domain.
  emailLinks: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
  billing: Boolean(process.env.STRIPE_SECRET_KEY),
  freeChecks: Number(process.env.FREE_CHECKS_BEFORE_SIGNUP ?? 3),
  dailyLimit: Number(process.env.DAILY_CHECKS_PER_USER ?? 20),
  trialDays: Number(process.env.TRIAL_DAYS ?? 7),
  priceMonthlyCents: Number(process.env.PRICE_MONTHLY_CENTS ?? 999),
  priceYearlyCents: Number(process.env.PRICE_YEARLY_CENTS ?? 7900),
};

export function originOf(req: Request): string {
  return process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
}

/** Only allow same-site relative redirects. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanEmail(v: unknown): string | null {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return EMAIL_RE.test(e) && e.length <= 254 ? e : null;
}
