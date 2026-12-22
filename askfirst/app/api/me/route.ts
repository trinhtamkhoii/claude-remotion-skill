import { config } from "@/lib/config";
import { getRedis } from "@/lib/redis";
import { MOCK_OK, handle, has, json } from "@/lib/sv";
import { currentUser } from "@/lib/svAccount";
import { publicPlan } from "@/lib/svPlan";
import { freeLeft } from "@/lib/svQuota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(req, async () => {
    const db = Boolean(getRedis());
    const user = await currentUser();
    const open = (configured: boolean) => db && (configured || MOCK_OK);
    return json({
      user: user ? { email: user.email, name: user.name } : null,
      providers: db && config.googleLogin ? ["google"] : [],
      test: MOCK_OK && !(has.script && has.video && has.billing),
      ready: { script: open(has.script), video: open(has.video), billing: open(has.billing) },
      freeLeft: user ? await freeLeft(user.id) : 1,
      plan: user ? await publicPlan(user.id).catch(() => null) : null,
    });
  });
}
