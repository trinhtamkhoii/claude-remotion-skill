import { Fail, handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { setPost } from "@/lib/svLearn";
import { publicPlan } from "@/lib/svPlan";

export const runtime = "nodejs";

/** {url}: a paying customer adds the link of a video they posted. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    const plan = await publicPlan(user.id);
    if (!plan || plan.single) throw new Fail(403, "need_plan", "This comes with the paid videos.");
    const { url } = await readBody(req);
    return json({ learn: await setPost(user.id, url) });
  });
}
