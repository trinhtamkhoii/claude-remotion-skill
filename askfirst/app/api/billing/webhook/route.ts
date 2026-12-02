import { NextResponse } from "next/server";
import { applySubscription } from "@/lib/billing";
import { stripe, verifyWebhook, type StripeSubscription } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const raw = await req.text();
  if (!secret || !verifyWebhook(raw, req.headers.get("stripe-signature"), secret)) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  const event = JSON.parse(raw) as { type: string; data: { object: Record<string, unknown> } };
  const obj = event.data.object;

  try {
    if (event.type === "checkout.session.completed" && typeof obj.subscription === "string") {
      const sub = await stripe<StripeSubscription>("GET", `subscriptions/${obj.subscription}`);
      await applySubscription(sub, typeof obj.client_reference_id === "string" ? obj.client_reference_id : undefined);
    } else if (event.type.startsWith("customer.subscription.")) {
      await applySubscription(obj as unknown as StripeSubscription);
    }
  } catch (err) {
    console.error("webhook error", err);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
