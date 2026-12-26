import { config } from "@/lib/config";
import { mailOn } from "@/lib/mail";
import { getRedis } from "@/lib/redis";
import { MOCK_OK, handle, has, json } from "@/lib/sv";
import { currentUser, linkKey } from "@/lib/svAccount";
import { freeLeft } from "@/lib/svOrder";
import { publicPlan } from "@/lib/svPlan";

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
      freeLeft: user ? await freeLeft(user.id) : 1,
      plan: user ? await publicPlan(user.id).catch(() => null) : null,
    });
  });
}
