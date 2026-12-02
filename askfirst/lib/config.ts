/** Which optional features are switched on, based on environment variables. */
export const config = {
  googleLogin: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  // Magic-link emails need Resend and a "from" address on a verified domain.
  emailLinks: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
  billing: Boolean(process.env.STRIPE_SECRET_KEY),
  freeChecks: Number(process.env.FREE_CHECKS_BEFORE_SIGNUP ?? 3),
  dailyLimit: Number(process.env.DAILY_CHECKS_PER_USER ?? 10),
  trialDays: Number(process.env.TRIAL_DAYS ?? 14),
  // Forward-to-check address (Resend inbound). Shown to parents only once set, e.g. check@askfirst.now.
  inboundEmail: process.env.INBOUND_EMAIL && process.env.RESEND_WEBHOOK_SECRET ? process.env.INBOUND_EMAIL : "",
  // Chrome Web Store link for AskFirst Shield, once it's published. Until then /shield shows manual install steps.
  shieldStoreUrl: process.env.SHIELD_STORE_URL ?? "",
  // Kept for older screens: the Family plan's prices.
  priceMonthlyCents: Number(process.env.PRICE_FAMILY_MONTHLY_CENTS ?? 1999),
  priceYearlyCents: Number(process.env.PRICE_FAMILY_YEARLY_CENTS ?? 14900),
};

export type Tier = "solo" | "family";

/** The two plans. Yearly is shown first and pre-selected. */
export const PLANS: Record<Tier, { name: string; parents: number; monthlyCents: number; yearlyCents: number; blurb: string }> = {
  solo: {
    name: "AskFirst",
    parents: 1,
    monthlyCents: Number(process.env.PRICE_SOLO_MONTHLY_CENTS ?? 1299),
    yearlyCents: Number(process.env.PRICE_SOLO_YEARLY_CENTS ?? 9900),
    blurb: "Protects 1 parent: Shield on their computer, unlimited checks, alerts to you.",
  },
  family: {
    name: "AskFirst Family",
    parents: 4,
    monthlyCents: Number(process.env.PRICE_FAMILY_MONTHLY_CENTS ?? 1999),
    yearlyCents: Number(process.env.PRICE_FAMILY_YEARLY_CENTS ?? 14900),
    blurb: "Protects up to 4 parents and grandparents, with alerts to you.",
  },
};

export function isTier(v: unknown): v is Tier {
  return v === "solo" || v === "family";
}

/** What a subscriber's plan includes. Subscribers from before the two plans keep their 2 parents. */
export function planLimits(tier: string | undefined): { parents: number } {
  return isTier(tier) ? { parents: PLANS[tier].parents } : { parents: 2 };
}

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
