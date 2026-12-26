import { originOf } from "@/lib/config";
import { mail } from "@/lib/mail";
import { handle, json, readBody } from "@/lib/sv";
import { currentUser, keepGuest, linkKey, newGuest, pageLink, requireUser } from "@/lib/svAccount";
import { ordersOf, placeOrder, viewOrder } from "@/lib/svOrder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The signed-in customer's own orders, newest first. */
export async function GET(req: Request) {
  return handle(req, async () => json({ orders: (await ordersOf((await requireUser()).id)).map(viewOrder) }));
}

/** A first order needs only {email} besides the idea: no password, no sign-up. */
export async function POST(req: Request) {
  return handle(req, async () => {
    const body = await readBody(req);
    const known = await currentUser();
    const user = known ?? newGuest(body.email);
    const order = await placeOrder(req, user, body);
    if (!known) await keepGuest(user);
    await mail(user.email, "got", pageLink(originOf(req), user.id, user.guest));
    return json({ order: viewOrder(order), key: user.guest ? linkKey(user) : undefined }, 201);
  });
}
