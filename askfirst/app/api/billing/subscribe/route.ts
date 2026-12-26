import { Fail, handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { hadFree } from "@/lib/svOrder";
import { subscribe } from "@/lib/svPlan";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    const body = await readBody(req);
    // The price is ours. A request that sends anything but the bundle's id is refused.
    if (Object.keys(body).some((k) => k !== "plan")) throw new Fail(400, "price_is_ours", "We set the price. Reload the page and try again.");
    if (body.plan === "one" && !(await hadFree(user.id))) throw new Fail(403, "free_first", "Your first one is free. Get it before you buy one more.");
    return json({ url: await subscribe(req, user, body.plan) });
  });
}
