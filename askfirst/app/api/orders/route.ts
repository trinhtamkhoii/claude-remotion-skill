import { handle, json, readBody } from "@/lib/sv";
import { requireUser } from "@/lib/svAccount";
import { ordersOf, placeOrder, viewOrder } from "@/lib/svOrder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The signed-in customer's own orders, newest first. */
export async function GET(req: Request) {
  return handle(req, async () => json({ orders: (await ordersOf((await requireUser()).id)).map(viewOrder) }));
}

export async function POST(req: Request) {
  return handle(req, async () => {
    const user = await requireUser();
    return json({ order: viewOrder(await placeOrder(req, user, await readBody(req))) }, 201);
  });
}
