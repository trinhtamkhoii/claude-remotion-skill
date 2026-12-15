import { stripe } from "@/lib/stripe";
import { DEV_RE, WALLET_RE, adoptOnce, grant, packById, walletOf } from "@/lib/wallet";
import { localCents, multOf } from "@/lib/pricing";
import { STORY_RE, branchOf, storyOf, unlockKey } from "@/lib/part2";

type Session = {
  id: string;
  mode: string;
  status?: string;
  payment_status: string;
  amount_total: number | null;
  total_details?: { amount_discount?: number } | null;
  currency?: string;
  currency_conversion?: { amount_total?: number } | null; // Adaptive Pricing on older API versions: the amount in our USD price
  metadata?: Record<string, string>;
};

export type Claim = { ok: boolean; wallet?: string; pack?: string; story?: string; branch?: string };

/**
 * Read a Checkout session from Stripe and, if it is a paid purchase, give the buyer what they bought, once.
 * Safe to call any number of times (checkout return, retries, Stripe's webhook). Throws if nothing could be stored, so callers retry.
 * `device` is the device claiming it: it may not be the one that paid (for example the checkout opened in another browser),
 * so a paid Part 2 is also unlocked there, for one other device only. The session id is the proof of payment.
 */
export async function claimSession(id: string, device?: string): Promise<Claim> {
  const s = await stripe<Session>("GET", `checkout/sessions/${id}`);
  const m = s.metadata || {};
  const pack = packById(m.pack);
  // 100%-off promotion code (codes exist only in our Stripe dashboard): Stripe reports it as paid (or no_payment_required) with a total of 0.
  // Only that exact shape counts as free: a finished session, total 0, with a real discount. Free claims book no revenue and no sale.
  const free = s.status === "complete" && (s.payment_status === "paid" || s.payment_status === "no_payment_required") && s.amount_total === 0 && (s.total_details?.amount_discount || 0) > 0;
  if (s.mode !== "payment" || m.kind !== "credits" || (s.payment_status !== "paid" && !free) || !pack || !DEV_RE.test(m.device || "")) return { ok: false };
  // What we charged (our checkout writes it into the session), falling back to today's price for sessions made before that.
  const charged = Number(m.cents);
  const expected = Number.isFinite(charged) && charged > 0 ? charged : localCents(pack.cents, multOf((m.country || "US").toUpperCase()));
  // Only an amount in US dollars can be compared with our price. With Adaptive Pricing a UK or EU buyer is charged in their own
  // currency, and that number must never lock out someone who paid, so then we trust "paid" and book our own price.
  const usd = s.currency_conversion?.amount_total ?? (s.currency === "usd" ? s.amount_total : null);
  if (!free && typeof usd === "number" && usd < expected) {
    console.error("claim: paid amount below price", { id, usd, expected, pack: pack.id });
    return { ok: false };
  }
  const paid = free ? 0 : typeof usd === "number" ? usd : expected;
  const w = m.wallet && WALLET_RE.test(m.wallet) ? m.wallet : walletOf(m.device);

  if (pack.unlock) {
    const story = m.story || "";
    if (!STORY_RE.test(story)) return { ok: false };
    const st = storyOf(story);
    const branch = (st && branchOf(st, m.branch)) || m.branch || "";
    await grant(w, pack, s.id, paid, unlockKey(story));
    const mine = w.startsWith("u:") ? w : device && DEV_RE.test(device) ? walletOf(device) : w; // an account's purchase belongs to the account
    if (mine !== w && !(await adoptOnce(s.id, mine, unlockKey(story)))) return { ok: false }; // this payment already unlocked another device
    return { ok: true, wallet: mine, pack: pack.id, story, branch };
  }

  await grant(w, pack, s.id, paid);
  return { ok: true, wallet: w, pack: pack.id };
}
