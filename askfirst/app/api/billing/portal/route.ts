import { NextResponse } from "next/server";
import { config, originOf } from "@/lib/config";
import { stripe } from "@/lib/stripe";
import { DEV_RE, subOf } from "@/lib/wallet";
import { walletFor } from "@/lib/viewer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/billing/portal { device } -> { url } Stripe customer portal: cancel or change the subscription in one tap. */
export async function POST(req: Request) {
  if (!config.billing) return NextResponse.json({ error: "Payments aren't switched on yet." }, { status: 503 });
  let b: { device?: unknown } = {};
  try {
    b = await req.json();
  } catch {
    /* empty */
  }
  const device = String(b.device || "");
  if (!DEV_RE.test(device)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const subId = await subOf(await walletFor(device));
  if (!subId) return NextResponse.json({ error: "No subscription on this account." }, { status: 404 });
  try {
    const sub = await stripe<{ customer: string }>("GET", `subscriptions/${subId}`);
    const s = await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer: sub.customer, return_url: `${originOf(req)}/` });
    return NextResponse.json({ url: s.url });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Couldn't open subscription settings. Please try again." }, { status: 502 });
  }
}
