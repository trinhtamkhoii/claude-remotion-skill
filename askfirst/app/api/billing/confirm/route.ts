import { Fail, handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { confirm } from "@/lib/svPlan";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    const { session_id } = await readBody(req);
    if (!(await confirm(user, String(session_id || "")))) throw new Fail(402, "not_paid", "We couldn't confirm that payment yet.");
    return json({ ok: true });
  });
}
