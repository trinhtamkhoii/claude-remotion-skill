import { NextResponse } from "next/server";
import { config, originOf } from "@/lib/config";
import { getSessionEmail } from "@/lib/session";
import { stripe } from "@/lib/stripe";
import { getUser } from "@/lib/users";

export const runtime = "nodejs";

/** Stripe's page to cancel or change card. */
export async function POST(req: Request) {
  const email = await getSessionEmail();
  const user = email ? await getUser(email) : null;
  if (!config.billing || !user?.customerId) {
    return NextResponse.json({ error: "No subscription found." }, { status: 404 });
  }
  try {
    const portal = await stripe<{ url: string }>("POST", "billing_portal/sessions", {
      customer: user.customerId,
      return_url: `${originOf(req)}/account`,
    });
    return NextResponse.json({ url: portal.url });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Sorry, that page isn't available right now." }, { status: 502 });
  }
}
