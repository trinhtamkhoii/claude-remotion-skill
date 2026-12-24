import { config } from "@/lib/config";
import { getRedis } from "@/lib/redis";
import { AI_STYLES, MOCK_OK, handle, has, json } from "@/lib/sv";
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
      test: MOCK_OK && !(has.script && (has.video || !AI_STYLES) && has.billing),
      ai: AI_STYLES, // false = hide cartoon, clay, anime and realistic
      ready: { script: open(has.script), video: AI_STYLES && open(has.video), billing: open(has.billing) && open(has.script) },
      freeLeft: user ? await freeLeft(user.id) : 1,
      plan: user ? await publicPlan(user.id).catch(() => null) : null,
    });
  });
}
