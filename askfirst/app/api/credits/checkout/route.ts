import { NextResponse } from "next/server";
import { config, originOf } from "@/lib/config";
import { stripe } from "@/lib/stripe";
import { count } from "@/lib/redis";
import { DEV_RE, hasBought, packById, subById, walletState } from "@/lib/wallet";
import { walletFor } from "@/lib/viewer";
import { BLOCKED, countryOf, localCents, multOf } from "@/lib/pricing";

export const runtime = "nodejs";

/** POST /api/credits/checkout { device, pack, back } -> { url } Stripe Checkout (Apple Pay / Google Pay / card): one-time pack or sub_week / sub_month. */
export async function POST(req: Request) {
  if (!config.billing) return NextResponse.json({ error: "Payments aren't switched on yet." }, { status: 503 });
  let b: { device?: unknown; pack?: unknown; back?: unknown } = {};
  try {
    b = await req.json();
  } catch {
    /* empty */
  }
  const device = String(b.device || "");
  const pack = packById(b.pack);
  const sub = subById(b.pack);
  if (!DEV_RE.test(device) || !(pack || sub)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const country = countryOf(req);
  if (BLOCKED.has(country)) return NextResponse.json({ error: "Sorry, payments aren't available in your country." }, { status: 451 });
  const wallet = await walletFor(device);
  const back = typeof b.back === "string" && /^[a-z0-9-]{1,60}-[0-9a-z]{1,6}$/.test(b.back) ? "#" + b.back : "";
  const origin = originOf(req);
  if (sub) {
    if ((await walletState(wallet)).subActive) {
      return NextResponse.json({ error: "You already have a subscription. Manage it in Me." }, { status: 409 });
    }
    try {
      const s = await stripe<{ url: string }>("POST", "checkout/sessions", {
        mode: "subscription",
        "line_items[0][quantity]": 1,
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": localCents(sub.cents, multOf(country)),
        "line_items[0][price_data][recurring][interval]": sub.interval,
        "line_items[0][price_data][product_data][name]": `AskFirst Unlimited · ${sub.label}`,
        "line_items[0][price_data][product_data][tax_code]": "txcd_10000000",
        "adaptive_pricing[enabled]": "true", // supported for subscriptions (cards, Apple Pay, Google Pay)
        "metadata[kind]": "sub",
        "metadata[device]": device,
        "metadata[pack]": sub.id,
        "metadata[country]": country,
        "metadata[wallet]": wallet,
        "subscription_data[description]": `Watch every episode. Renews every ${sub.interval} until you cancel. Cancel anytime in Me.`,
        "subscription_data[metadata][wallet]": wallet,
        "subscription_data[metadata][pack]": sub.id,
        client_reference_id: wallet,
        success_url: `${origin}/?paid={CHECKOUT_SESSION_ID}${back}`,
        cancel_url: `${origin}/${back}`,
      });
      await count("sub:checkout");
      return NextResponse.json({ url: s.url });
    } catch (err) {
      console.error(err);
      return NextResponse.json({ error: "Payments aren't working right now. Please try again." }, { status: 502 });
    }
  }
  if (!pack) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const cents = localCents(pack.cents, multOf(country));
  if (pack.id === "first" && (await hasBought(wallet))) {
    return NextResponse.json({ error: "The Starter deal is for your first purchase only." }, { status: 409 });
  }
  const desc = pack.days
    ? `Watch every episode for ${pack.days} days. One payment, never renews.`
    : `${pack.credits}${pack.bonus ? ` + ${pack.bonus} bonus` : ""} credits. Unlock any episode for 10 credits. Credits don't expire.`;
  try {
    const s = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "payment",
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": cents,
      "adaptive_pricing[enabled]": "true", // show the local currency; the customer pays the FX cost
      "line_items[0][price_data][product_data][name]": `AskFirst ${pack.label}`,
      "line_items[0][price_data][product_data][description]": desc,
      "line_items[0][price_data][product_data][tax_code]": "txcd_10000000", // Stripe: electronically supplied services
      "metadata[kind]": "credits",
      "metadata[device]": device,
      "metadata[pack]": pack.id,
      "metadata[country]": country,
      "metadata[wallet]": wallet,
      client_reference_id: wallet,
      success_url: `${origin}/?paid={CHECKOUT_SESSION_ID}${back}`,
      cancel_url: `${origin}/${back}`,
    });
    await count("credits:checkout");
    return NextResponse.json({ url: s.url });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Payments aren't working right now. Please try again." }, { status: 502 });
  }
}
