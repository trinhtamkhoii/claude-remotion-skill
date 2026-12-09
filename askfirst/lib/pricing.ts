import { PACKS, SUBS, type Pack, type Sub } from "@/lib/wallet";

/**
 * Regional prices, YouTube-style: cheaper where incomes are lower. Stripe Adaptive Pricing then shows
 * the local currency at checkout. Country comes from Vercel's x-vercel-ip-country header.
 * Floor $1.49 so Stripe's fixed fee never eats a sale. Countries Stripe can't serve are blocked.
 */
export const BLOCKED = new Set(["CU", "IR", "KP", "SY", "RU", "BY"]);
const TIER: [number, string][] = [
  [0.8, "JP HK TW"],
  [0.7, "KR ES IT PT GR CZ PL SI EE LT LV SK HR CY MT IL"],
  [0.5, "MX CO AR CL PE UY CR PA DO EC MY ZA TR RO HU BG RS SA AE QA"],
  [0.45, "BR TH"],
  [0.35, "ID VN PH EG MA KE UA GE AM KZ LK GT HN BO PY"],
  [0.25, "IN PK BD NG NP KH MM"],
];
const MULT: Record<string, number> = {};
for (const [m, cs] of TIER) for (const c of cs.split(" ")) MULT[c] = m;

export const countryOf = (req: Request) => (req.headers.get("x-vercel-ip-country") || "US").toUpperCase();
export const multOf = (c: string) => MULT[c] ?? 1;

/** 499 x 0.35 = 175 -> 199; never below 149; full price stays exact. */
export function localCents(cents: number, m: number): number {
  if (m >= 1) return cents;
  return Math.max(149, Math.ceil((cents * m) / 50) * 50 - 1);
}

export function packsFor(country: string): Pack[] {
  const m = multOf(country);
  return PACKS.map((p) => ({ ...p, cents: localCents(p.cents, m) }));
}

export function subsFor(country: string): Sub[] {
  const m = multOf(country);
  return SUBS.map((s) => ({ ...s, cents: localCents(s.cents, m) }));
}
