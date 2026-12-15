import { NextResponse } from "next/server";
import { config, originOf } from "@/lib/config";
import { stripe } from "@/lib/stripe";
import { count } from "@/lib/redis";
import { DEV_RE, hasBought, packById } from "@/lib/wallet";
import { walletFor } from "@/lib/viewer";
import { BLOCKED, countryOf, localCents, multOf } from "@/lib/pricing";

export const runtime = "nodejs";

/** POST /api/credits/checkout { device, pack, back } -> { url } Stripe Checkout (Apple Pay / Google Pay / card): one-time packs and passes only (no auto-renewing plans until Gate 5). */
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
  if (!DEV_RE.test(device) || !pack) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const country = countryOf(req);
  if (BLOCKED.has(country)) return NextResponse.json({ error: "Sorry, payments aren't available in your country." }, { status: 451 });
  const wallet = await walletFor(device);
  const back = typeof b.back === "string" && /^[a-z0-9-]{1,60}-[0-9a-z]{1,6}$/.test(b.back) ? "#" + b.back : "";
  const origin = originOf(req);
  const cents = localCents(pack.cents, multOf(country));
  if (pack.id === "first" && (await hasBought(wallet))) {
    return NextResponse.json({ error: "The Starter deal is for your first purchase only." }, { status: 409 });
  }
  const desc = pack.days
    ? `Watch every episode for ${pack.days} days. One payment, never renews.`
    : `${pack.credits}${pack.bonus ? ` + ${pack.bonus} bonus` : ""} credits. One payment, never renews. Credits never expire. Unlock any episode for 10 credits.`;
  try {
    const s = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "payment",
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": cents,
      "adaptive_pricing[enabled]": "true", // show the local currency; the customer pays the FX cost
      allow_promotion_codes: "true", // codes are made in the Stripe dashboard (e.g. a single-use 100% test code)
      "line_items[0][price_data][product_data][name]": `AskFirst ${pack.label}`,
      "line_items[0][price_data][product_data][description]": desc,
      "line_items[0][price_data][product_data][tax_code]": "txcd_10000000", // Stripe: electronically supplied services
      "line_items[0][price_data][product_data][images][0]": `${origin}/feed/pay-${pack.id}.png`, // big pack picture at the top of the payment page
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
