import { NextResponse } from "next/server";
import { claimSession } from "@/lib/credits";
import { stripe, verifyWebhook } from "@/lib/stripe";
import { grantPlan } from "@/lib/studio";

export const runtime = "nodejs";

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };

const EVENT_ID = /^evt_[A-Za-z0-9]+$/;

/**
 * Stripe tells us when a Checkout payment completes (checkout.session.completed, and checkout.session.async_payment_succeeded for slow methods). This is the safety net behind the page:
 * even if the buyer closes the tab before the page confirms the payment, the purchase is still given to them here.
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
    // "completed" arrives paid for cards and wallets; slow methods (bank debit) arrive unpaid and then send "async_payment_succeeded".
    // AskFirst Studio plans: credits for the first month (checkout) and for each renewal (invoice), once per Stripe object.
    const sm = obj.metadata as Record<string, string> | undefined;
    if (event.type === "checkout.session.completed" && sm?.kind === "studio" && obj.payment_status === "paid" && typeof obj.id === "string") {
      await grantPlan(sm.device, sm.plan, obj.id);
      return NextResponse.json({ received: true });
    }
    const sub = (obj.subscription_details as { metadata?: Record<string, string> } | undefined)?.metadata;
    if (event.type === "invoice.paid" && obj.billing_reason === "subscription_cycle" && sub?.kind === "studio" && typeof obj.id === "string") {
      await grantPlan(sub.device, sub.plan, obj.id);
      return NextResponse.json({ received: true });
    }
    if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && typeof obj.id === "string") {
      await claimSession(obj.id); // idempotent: gives the credits or the Part 2 unlock once, and does nothing while it is still unpaid
    }
  } catch (err) {
    console.error("webhook error", err);
    return NextResponse.json({ error: "failed" }, { status: 500 }); // Stripe retries
  }
  return NextResponse.json({ received: true });
}
