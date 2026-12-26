import { originOf } from "@/lib/config";
import { mail } from "@/lib/mail";
import { handle, json, readBody } from "@/lib/sv";
import { pageLink } from "@/lib/svAccount";
import { study } from "@/lib/svIdeas";
import { allOrders, moveOrder, ourView, type Order } from "@/lib/svOrder";
import { ours } from "@/lib/svOurs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Each order with the customer's page and reels of its format to study. */
const full = (req: Request, o: Order) => ({ ...ourView(o), page: pageLink(originOf(req), o.uid, o.guest), study: study(o.concept) });

export async function GET(req: Request) {
  return handle(req, async () => {
    ours(req);
    return json({ orders: (await allOrders()).map((o) => full(req, o)) });
  });
}

/** {id, step, stage?, video?} or {id, change}: what the customer sees on their page. mailed = they were emailed that it is ready. */
export async function POST(req: Request) {
  return handle(req, async () => {
    ours(req);
    const { order, ready } = await moveOrder(await readBody(req));
    const mailed = ready && (await mail(order.email, "ready", pageLink(originOf(req), order.uid, order.guest)));
    return json({ order: full(req, order), mailed });
  });
}
