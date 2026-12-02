import { NextResponse } from "next/server";
import { syncCheckoutSession } from "@/lib/billing";
import { config, PLANS } from "@/lib/config";
import { getFamily } from "@/lib/family";
import { getSessionEmail } from "@/lib/session";
import { getStore } from "@/lib/store";
import { getUser, hasPlan } from "@/lib/users";
import { getFamilyId, getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

/** Who is this, and what can they do? Used by the page to decide what to show. */
export async function GET(req: Request) {
  const email = await getSessionEmail();
  const cs = new URL(req.url).searchParams.get("cs");
  if (email && cs && config.billing) {
    try {
      await syncCheckoutSession(cs, email);
    } catch (err) {
      console.error("checkout sync failed", err);
    }
  }
  const user = email ? await getUser(email) : null;
  const vid = await getVisitorId();
  const used = await getStore().get(`checks:visitor:${vid}`);
  const family = await getFamily(await getFamilyId());
  const familyOwner = family ? await getUser(family.ownerEmail) : null;

  return NextResponse.json({
    email,
    plan: hasPlan(user),
    status: user?.status ?? null,
    trialEnd: user?.trialEnd ?? null,
    hasBilling: Boolean(user?.customerId),
    freeLeft: Math.max(0, config.freeChecks - used),
    family: family && hasPlan(familyOwner) ? { parentName: family.parentName } : null,
    features: {
      google: config.googleLogin,
      emailLinks: config.emailLinks,
      billing: config.billing,
      trialDays: config.trialDays,
      monthly: config.priceMonthlyCents / 100,
      yearly: config.priceYearlyCents / 100,
      plans: (["solo", "family"] as const).map((tier) => ({
        tier,
        name: PLANS[tier].name,
        parents: PLANS[tier].parents,
        monthly: PLANS[tier].monthlyCents / 100,
        yearly: PLANS[tier].yearlyCents / 100,
      })),
    },
  });
}
