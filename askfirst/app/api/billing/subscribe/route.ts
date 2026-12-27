import { Fail, handle, json, readBody } from "@/lib/sv";
import { currentUser } from "@/lib/svAccount";
import { hadFree } from "@/lib/svOrder";
import { buyer, subscribe } from "@/lib/svPlan";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(req, async () => {
    const body = await readBody(req);
    // The price is ours. A request that sends anything but the bundle's id (and, when new here, an email) is refused.
    if (Object.keys(body).some((k) => k !== "plan" && k !== "email")) throw new Fail(400, "price_is_ours", "We set the price. Reload the page and try again.");
    const user = (await currentUser()) ?? (await buyer(req, body.email, body.plan));
    if (body.plan === "one" && !(await hadFree(user.id))) throw new Fail(403, "free_first", "Your first one is free. Get it before you buy one more.");
    return json({ url: await subscribe(req, user, body.plan) });
  });
}
