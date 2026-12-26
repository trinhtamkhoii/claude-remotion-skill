import { config } from "@/lib/config";
import { mailOn } from "@/lib/mail";
import { getRedis } from "@/lib/redis";
import { MOCK_OK, handle, has, json } from "@/lib/sv";
import { currentUser, linkKey } from "@/lib/svAccount";
import { freeLeft, hadFree } from "@/lib/svOrder";
import { founding, fullPlans, packCredit, publicPlan } from "@/lib/svPlan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(req, async () => {
    const db = Boolean(getRedis());
    const user = await currentUser();
    return json({
      user: user ? { email: user.email } : null,
      key: user?.guest ? linkKey(user) : undefined, // their private page
      mail: mailOn(),
      google: db && config.googleLogin,
      test: MOCK_OK && !(has.script && has.billing),
      billing: db && ((has.billing && has.script) || MOCK_OK),
      founding: db ? await founding().catch(() => false) : false, // false shows the regular prices
      freeLeft: user ? await freeLeft(user.id) : 1,
      one: user ? await hadFree(user.id).catch(() => false) : false, // may buy one more video
      plan: user ? await publicPlan(user.id).catch(() => null) : null,
      credit: user && db ? await packCredit(user).catch(() => null) : null, // their pack comes off a first month
      full: db ? await fullPlans(user?.id).catch(() => []) : [], // limited bundles with no place left
    });
  });
}
