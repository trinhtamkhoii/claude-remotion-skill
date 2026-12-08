import { stripe } from "@/lib/stripe";
import { grant, packById } from "@/lib/wallet";

type Session = { id: string; mode: string; payment_status: string; amount_total: number | null; metadata?: Record<string, string> };

/** Read a Checkout session from Stripe and, if it's a paid credits purchase, add it to the wallet once. */
export async function claimSession(id: string): Promise<{ ok: boolean; wallet?: string; pack?: string }> {
  const s = await stripe<Session>("GET", `checkout/sessions/${id}`);
  const m = s.metadata || {};
  const pack = packById(m.pack);
  if (s.mode !== "payment" || m.kind !== "credits" || s.payment_status !== "paid" || !pack || !m.device) return { ok: false };
  if (s.amount_total !== pack.cents) return { ok: false };
  const w = m.wallet && /^(u:[0-9a-f]{24}|d:[a-zA-Z0-9-]{8,64})$/.test(m.wallet) ? m.wallet : "d:" + m.device;
  await grant(w, pack, s.id);
  return { ok: true, wallet: w, pack: pack.id };
}
