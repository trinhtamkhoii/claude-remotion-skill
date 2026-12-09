import { NextResponse } from "next/server";
import { claimSession, syncSub } from "@/lib/credits";
import { WALLET_RE, endSub } from "@/lib/wallet";
import { getRedis } from "@/lib/redis";
import { stripe, verifyWebhook } from "@/lib/stripe";

export const runtime = "nodejs";

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };

const EVENT_ID = /^evt_[A-Za-z0-9]+$/;

/**
 * Stripe tells us when a credits / Unlimited pass payment completes, when a subscription is paid or renews
 * (invoice.paid), and when it ends (customer.subscription.deleted).
 * With STRIPE_WEBHOOK_SECRET set we check Stripe's signature. Without it we don't trust the body at all:
 * we take only the event ID and fetch that event from Stripe with our secret key, so only real events count.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  let event: StripeEvent;

  try {
    if (secret) {
      if (!verifyWebhook(raw, req.headers.get("stripe-signature"), secret)) {
        return NextResponse.json({ error: "bad signature" }, { status: 400 });
      }
      event = JSON.parse(raw) as StripeEvent;
    } else {
      const id = (JSON.parse(raw) as { id?: unknown }).id;
      if (typeof id !== "string" || !EVENT_ID.test(id)) {
        return NextResponse.json({ error: "bad event" }, { status: 400 });
      }
      event = await stripe<StripeEvent>("GET", `events/${id}`);
    }
  } catch {
    return NextResponse.json({ error: "bad event" }, { status: 400 });
  }

  const obj = event.data.object;
  try {
    if (event.type === "checkout.session.completed" && typeof obj.id === "string") {
      await claimSession(obj.id); // credits / Unlimited pass / first subscription period (idempotent)
    } else if (event.type === "invoice.paid") {
      await invoicePaid(obj);
    } else if (event.type === "customer.subscription.deleted" && typeof obj.id === "string") {
      const w = (obj.metadata as Record<string, string> | undefined)?.wallet;
      if (w && WALLET_RE.test(w)) await endSub(w, obj.id);
    }
  } catch (err) {
    console.error("webhook error", err);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}

type Invoice = {
  id?: string;
  amount_paid?: number;
  subscription?: string | null; // API versions before 2025-03-31
  parent?: { subscription_details?: { subscription?: string } | null } | null;
  lines?: { data?: { period?: { end?: number } }[] };
};

/** A subscription invoice was paid (first period or a renewal): extend the pass to the period end. */
async function invoicePaid(obj: Record<string, unknown>) {
  const inv = obj as Invoice;
  const subId = inv.parent?.subscription_details?.subscription || inv.subscription;
  if (typeof subId !== "string") return;
  const end = Math.max(0, ...(inv.lines?.data || []).map((l) => l.period?.end || 0));
  const r = await syncSub(subId, end);
  if (r.ok && inv.id && (await getRedis()?.set(`paid:${inv.id}`, r.wallet!, { nx: true }))) {
    await getRedis()?.incrby("stat:revenue_cents", inv.amount_paid || 0);
  }
}
