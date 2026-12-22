import { handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { setCancel } from "@/lib/svPlan";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    const { resume } = await readBody(req);
    return json({ plan: await setCancel(user, resume === true) });
  });
}
