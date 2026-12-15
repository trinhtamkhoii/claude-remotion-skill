import { NextResponse } from "next/server";
import { config, originOf } from "@/lib/config";
import { stripe } from "@/lib/stripe";
import { count, getRedis } from "@/lib/redis";
import { DEV_RE, hasBought, owns, packById, walletOf } from "@/lib/wallet";
import { BLOCKED, countryOf, localCents, multOf } from "@/lib/pricing";
import { branchOf, storyOf, unlockKey } from "@/lib/part2";
import { loginRequired, sessionOf, userWallet } from "@/lib/auth";

export const runtime = "nodejs";

/**
 * POST /api/credits/checkout { device, pack, back, story?, branch? } -> { url } Stripe Checkout (Apple Pay / Google Pay / card).
 * One-time payments only, never a subscription. Packs: "p2" (Part 2 of a story; needs story + branch), "first" (Starter), "c100".
 * A checkout that is still open is handed out again, so tapping twice (or coming back from Stripe) never makes a second one to pay.
 */
export async function POST(req: Request) {
  if (!config.billing) return NextResponse.json({ error: "Payments aren't switched on yet." }, { status: 503 });
  let b: { device?: unknown; pack?: unknown; back?: unknown; story?: unknown; branch?: unknown } = {};
  try {
    b = (await req.json()) ?? {};
  } catch {
    /* empty */
  }
  const device = String(b.device || "");
  const pack = packById(b.pack);
  if (!DEV_RE.test(device) || !pack || !pack.sale) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const country = countryOf(req);
  if (BLOCKED.has(country)) return NextResponse.json({ error: "Sorry, payments aren't available in your country." }, { status: 451 });
  const uid = sessionOf(req);
  if (!uid && loginRequired()) return NextResponse.json({ error: "Sign in to buy.", login: true }, { status: 401 }); // guests watch free; buying needs an account
  const wallet = uid ? userWallet(uid) : walletOf(device);
  const origin = originOf(req);
  const cents = localCents(pack.cents, multOf(country));
  const r = getRedis();
  if (!r) return NextResponse.json({ error: "Payments aren't working right now. Please try again." }, { status: 503 }); // never take money we could not give goods for

  let story = "";
  let branch = "";
  let title = "";
  if (pack.unlock) {
    const st = storyOf(b.story);
    const br = st ? branchOf(st, b.branch) : null;
    if (!st || !br) return NextResponse.json({ error: "bad request" }, { status: 400 });
    story = String(b.story);
    branch = br;
    title = st.title;
    if (await owns(wallet, unlockKey(story))) return NextResponse.json({ error: "You already own this Part 2.", owned: true }, { status: 409 });
  } else if (pack.id === "first" && (await hasBought(wallet))) {
    return NextResponse.json({ error: "The Starter deal is for your first purchase only." }, { status: 409 });
  }

  // Reuse a checkout that is still open (Starter: so the one-time deal can't be paid twice; Part 2: one per story, whichever pick it was made for,
  // because the unlock is for the whole story). Only one request at a time may create it, so two taps or two tabs can't make two.
  const openKey = pack.unlock ? `open:${wallet}:p2:${story}` : pack.id === "first" ? `open:${wallet}:first` : "";
  const openUrl = async () => {
    const open = await r.get<string>(openKey);
    return typeof open === "string" && open.startsWith("https://checkout.stripe.com/") ? open : "";
  };
  if (openKey) {
    const url = await openUrl();
    if (url) return NextResponse.json({ url });
    if (!(await r.set(`${openKey}:lock`, "1", { nx: true, ex: 30 }))) {
      await new Promise((ok) => setTimeout(ok, 1000)); // another request is creating it right now
      const again = await openUrl();
      if (again) return NextResponse.json({ url: again });
      return NextResponse.json({ error: "One moment, then try again." }, { status: 429 });
    }
  }

  const desc = pack.unlock
    ? `Part 2 of "${title}" (about 40 seconds). Your pick plays next. One payment, no subscription.`
    : `${pack.credits}${pack.bonus ? ` + ${pack.bonus} bonus` : ""} credits. One payment, never renews. Credits never expire. A continue costs 10 credits.`;
  const back = !pack.unlock && typeof b.back === "string" && /^[a-z0-9-]{1,60}-[0-9a-z]{1,6}$/.test(b.back) ? "#" + b.back : "";
  try {
    const s = await stripe<{ url: string }>("POST", "checkout/sessions", {
      mode: "payment",
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": cents,
      "adaptive_pricing[enabled]": "true", // show the local currency; the customer pays the FX cost
      "line_items[0][price_data][product_data][name]": pack.unlock ? `AskFirst Part 2: ${title}` : `AskFirst ${pack.label}`,
      "line_items[0][price_data][product_data][description]": desc,
      "line_items[0][price_data][product_data][tax_code]": "txcd_10000000", // Stripe: electronically supplied services
      "line_items[0][price_data][product_data][images][0]": `${origin}/feed/pay-${pack.id}.png`, // big picture at the top of the payment page
      "metadata[kind]": "credits",
      "metadata[device]": device,
      "metadata[pack]": pack.id,
      "metadata[country]": country,
      "metadata[wallet]": wallet,
      "metadata[cents]": cents, // what we charged, so the claim compares with this and not with a later price list
      ...(pack.unlock ? { "metadata[story]": story, "metadata[branch]": branch } : {}),
      allow_promotion_codes: "true", // codes are made in the Stripe dashboard (e.g. a single-use 100% test code)
      client_reference_id: wallet,
      ...(openKey ? { expires_at: Math.floor(Date.now() / 1000) + 1900 } : {}), // an open checkout is reused for about 30 minutes, so it must not outlive that
      success_url: pack.unlock ? `${origin}/?paid={CHECKOUT_SESSION_ID}&p2=${story}` : `${origin}/?paid={CHECKOUT_SESSION_ID}${back}`,
      cancel_url: pack.unlock ? `${origin}/?p2=${story}` : `${origin}/${back}`,
    });
    if (openKey && s.url) await r.set(openKey, s.url, { ex: 1890 }); // just under the session's own 1900 s, so a payable session never goes unseen
    await count(pack.unlock ? "credits:checkout_p2" : "credits:checkout");
    return NextResponse.json({ url: s.url });
  } catch (err) {
    console.error(err);
    if (openKey) await r.del(`${openKey}:lock`).catch(() => {});
    return NextResponse.json({ error: "Payments aren't working right now. Please try again." }, { status: 502 });
  }
}
