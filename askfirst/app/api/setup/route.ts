import { Fail, handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { publicPlan } from "@/lib/svPlan";
import { saveSetup } from "@/lib/svTeam";

export const runtime = "nodejs";

/** {instagram, facebook, youtube, competitors: [3], character: "yes"|"no"}: what a monthly customer tells us. Never a password. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    if (!(await publicPlan(user.id))?.sub) throw new Fail(403, "need_plan", "This comes with the monthly bundles.");
    return json({ setup: await saveSetup(user.id, await readBody(req)) });
  });
}
