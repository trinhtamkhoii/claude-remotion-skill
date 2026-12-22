import { Fail, handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { confirm } from "@/lib/svPlan";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    const { session_id } = await readBody(req);
    const result = await confirm(user, String(session_id || ""));
    if (result !== "ok") throw new Fail(result === "not_paid" ? 402 : 403, result, "We couldn't confirm that payment yet.");
    return json({ ok: true });
  });
}
