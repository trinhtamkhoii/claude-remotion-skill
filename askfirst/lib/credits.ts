import { stripe } from "@/lib/stripe";
import { WALLET_RE, extendSub, grant, packById } from "@/lib/wallet";
import { localCents, multOf } from "@/lib/pricing";

type Session = {
  id: string;
  mode: string;
  status?: string;
  payment_status: string;
  amount_total: number | null;
  total_details?: { amount_discount?: number } | null;
  currency_conversion?: { amount_total?: number } | null; // Adaptive Pricing: amount in our USD price
  subscription?: string | null;
  metadata?: Record<string, string>;
};
type Subscription = {
  id: string;
  status: string;
  current_period_end?: number;
  items?: { data?: { current_period_end?: number }[] };
  metadata?: Record<string, string>;
};

/** Read a Checkout session from Stripe and, if it's a paid credits purchase or subscription, add it to the wallet once. */
export async function claimSession(id: string): Promise<{ ok: boolean; wallet?: string; pack?: string }> {
  const s = await stripe<Session>("GET", `checkout/sessions/${id}`);
  const m = s.metadata || {};
  if (s.mode === "subscription") {
    if (m.kind !== "sub" || s.status !== "complete" || !s.subscription) return { ok: false };
    const r = await syncSub(s.subscription);
    return r.ok ? { ok: true, wallet: r.wallet, pack: m.pack } : { ok: false };
  }
  const pack = packById(m.pack);
  // 100%-off promotion code (codes exist only in our Stripe dashboard): the session completes with a total of 0.
  // Stripe reports these as payment_status "paid" (seen live 15 Dec 2026); "no_payment_required" is accepted too.
  const free =
    s.status === "complete" &&
    (s.payment_status === "paid" || s.payment_status === "no_payment_required") &&
    s.amount_total === 0 &&
    (s.total_details?.amount_discount || 0) > 0;
  if (s.mode !== "payment" || m.kind !== "credits" || (s.payment_status !== "paid" && !free) || !pack || !m.device) return { ok: false };
  // Regional price (country set server-side at checkout); with Adaptive Pricing the USD amount sits in currency_conversion.
  const paid = free ? 0 : s.currency_conversion?.amount_total ?? s.amount_total ?? 0;
  if (!free && paid < localCents(pack.cents, multOf((m.country || "US").toUpperCase()))) return { ok: false };
  const w = m.wallet && WALLET_RE.test(m.wallet) ? m.wallet : "d:" + m.device;
  await grant(w, pack, s.id, paid);
  return { ok: true, wallet: w, pack: pack.id };
}

/**
 * Read a subscription from Stripe and, if it's paid up, unlock its wallet until the current period ends.
 * Safe to call many times (checkout return, checkout.session.completed, every invoice.paid renewal).
 * `paidUntil` (seconds) is the period end of an invoice we know was just paid.
 */
export async function syncSub(subId: string, paidUntil = 0): Promise<{ ok: boolean; wallet?: string }> {
  const sub = await stripe<Subscription>("GET", `subscriptions/${subId}`);
  const w = sub.metadata?.wallet;
  if (!w || !WALLET_RE.test(w)) return { ok: false };
  // current_period_end lives on the subscription in older API versions and on its items since 2025-03-31.
  const end = Math.max(paidUntil, sub.current_period_end || 0, ...(sub.items?.data || []).map((i) => i.current_period_end || 0));
  if (!paidUntil && sub.status !== "active" && sub.status !== "trialing") return { ok: false };
  if (!end) return { ok: false };
  await extendSub(w, sub.id, end * 1000);
  return { ok: true, wallet: w };
}
