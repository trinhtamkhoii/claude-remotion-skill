import { NextResponse } from "next/server";
import { config, originOf } from "@/lib/config";
import { stripe } from "@/lib/stripe";
import { PLANS, cleanDevice } from "@/lib/studio";

export const runtime = "nodejs";

/** POST /api/studio/checkout { device, plan } -> { url }  Stripe Checkout, monthly plan that pays out credits. Placeholder prices (see lib/studio.ts). */
export async function POST(req: Request) {
  if (!config.billing) return NextResponse.json({ error: "Payments aren't switched on yet." }, { status: 503 });
  let b: { device?: unknown; plan?: unknown } = {};
  try {
    b = (await req.json()) ?? {};
  } catch {
    /* empty */
  }
  const device = cleanDevice(b.device);
  const plan = PLANS.find((p) => p.id === b.plan);
  if (!device || !plan) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const origin = originOf(req);
  try {
    const meta = { "metadata[kind]": "studio", "metadata[device]": device, "metadata[plan]": plan.id };
    const s = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "subscription",
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": plan.cents,
      "line_items[0][price_data][recurring][interval]": "month",
      "line_items[0][price_data][product_data][name]": `AskFirst Studio ${plan.label}: ${plan.credits} credits a month`,
      "line_items[0][price_data][product_data][description]": "AI ad studio credits. AI-generated ads. Cancel any time.",
      ...meta,
      "subscription_data[metadata][kind]": "studio",
      "subscription_data[metadata][device]": device,
      "subscription_data[metadata][plan]": plan.id,
      client_reference_id: device,
      success_url: `${origin}/studio?paid=1`,
      cancel_url: `${origin}/studio`,
    });
    return NextResponse.json({ url: s.url });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Payments aren't working right now. Please try again." }, { status: 502 });
  }
}
