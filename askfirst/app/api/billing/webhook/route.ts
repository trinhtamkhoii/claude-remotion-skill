import { NextResponse } from "next/server";
import { applySubscription } from "@/lib/billing";
import { claimSession } from "@/lib/credits";
import { stripe, verifyWebhook, type StripeSubscription } from "@/lib/stripe";

export const runtime = "nodejs";

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };

const EVENT_ID = /^evt_[A-Za-z0-9]+$/;

/**
 * Stripe tells us when a trial starts, renews or is cancelled.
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
    if (event.type === "checkout.session.completed" && obj.mode === "payment" && typeof obj.id === "string") {
      await claimSession(obj.id); // credits / Unlimited pass (idempotent)
    } else if (event.type === "checkout.session.completed" && typeof obj.subscription === "string") {
      const sub = await stripe<StripeSubscription>("GET", `subscriptions/${obj.subscription}`);
      await applySubscription(sub, typeof obj.client_reference_id === "string" ? obj.client_reference_id : undefined);
    } else if (event.type.startsWith("customer.subscription.") && typeof obj.id === "string") {
      // Always read the latest state, in case events arrive out of order.
      const sub = await stripe<StripeSubscription>("GET", `subscriptions/${obj.id}`);
      await applySubscription(sub);
    }
  } catch (err) {
    console.error("webhook error", err);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
