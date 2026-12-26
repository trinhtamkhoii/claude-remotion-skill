import { originOf } from "@/lib/config";
import { mail } from "@/lib/mail";
import { handle, json, readBody } from "@/lib/sv";
import { currentUser, pageLink } from "@/lib/svAccount";
import { joinWait } from "@/lib/svTeam";

export const runtime = "nodejs";

/** {plan, email?}: a place on the waiting list of a full bundle. A signed-in customer's own email is used. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const body = await readBody(req);
    const user = await currentUser();
    const email = await joinWait(req, user?.email || body.email, body.plan);
    if (user) await mail(email, "wait", pageLink(originOf(req), user.id, user.guest));
    return json({ ok: true });
  });
}
