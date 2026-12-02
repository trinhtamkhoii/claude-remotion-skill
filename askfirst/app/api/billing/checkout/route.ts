import { NextResponse } from "next/server";
import { config, isTier, originOf, PLANS, safeNext } from "@/lib/config";
import { getSessionEmail } from "@/lib/session";
import { stripe } from "@/lib/stripe";
import { getStore } from "@/lib/store";
import { getUser } from "@/lib/users";

export const runtime = "nodejs";

/** Start the free trial: Stripe Checkout with Apple Pay / Google Pay / card. */
export async function POST(req: Request) {
  if (!config.billing) {
    return NextResponse.json({ error: "Payments aren't switched on yet." }, { status: 503 });
  }
  const email = await getSessionEmail();
  if (!email) return NextResponse.json({ needLogin: true }, { status: 401 });

  let body: { plan?: unknown; next?: unknown; tier?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    /* defaults */
  }
  const yearly = body.plan !== "month";
  const tier = isTier(body.tier) ? body.tier : "family";
  const p = PLANS[tier];
  const next = safeNext(body.next);
  const origin = originOf(req);
  const user = await getUser(email);

  try {
    // Use the price set up in Stripe (lookup key e.g. askfirst_family_yearly); fall back to an inline price.
    const priceId = await findPrice(`askfirst_${tier}_${yearly ? "yearly" : "monthly"}`);
    const line = priceId
      ? { "line_items[0][price]": priceId }
      : {
          "line_items[0][price_data][currency]": "usd",
          "line_items[0][price_data][unit_amount]": yearly ? p.yearlyCents : p.monthlyCents,
          "line_items[0][price_data][recurring][interval]": yearly ? "year" : "month",
          "line_items[0][price_data][product_data][name]": p.name,
          "line_items[0][price_data][product_data][description]": p.blurb,
        };
    const session = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "subscription",
      "line_items[0][quantity]": 1,
      ...line,
      "subscription_data[trial_period_days]": config.trialDays,
      "subscription_data[metadata][email]": email,
      "subscription_data[metadata][tier]": tier,
      payment_method_collection: "always",
      allow_promotion_codes: true,
      client_reference_id: email,
      ...(user?.customerId ? { customer: user.customerId } : { customer_email: email }),
      success_url: `${origin}${next}${next.includes("?") ? "&" : "?"}trial=started&cs={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${next}`,
    });
    await getStore().incr("checkout:opened");
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Sorry, payments aren't working right now. Please try again." }, { status: 502 });
  }
}

async function findPrice(lookupKey: string): Promise<string | null> {
  try {
    const r = await stripe<{ data: { id: string }[] }>("GET", "prices", { "lookup_keys[]": lookupKey, active: true, limit: 1 });
    return r.data[0]?.id ?? null;
  } catch {
    return null;
  }
}
