import { Fail, handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { answerOrder, viewOrder } from "@/lib/svOrder";
import { publicPlan } from "@/lib/svPlan";

export const runtime = "nodejs";

/** {id, yes, video, post} or {id, change}: a We Run It customer's answer about one ready video. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    if (((await publicPlan(user.id))?.sub?.n ?? 0) < 60) throw new Fail(403, "need_plan", "This comes with We Run It.");
    return json({ order: viewOrder(await answerOrder(user.id, await readBody(req))) });
  });
}
