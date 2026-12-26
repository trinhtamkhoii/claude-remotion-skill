import { createHash, timingSafeEqual } from "crypto";
import { originOf } from "@/lib/config";
import { mail } from "@/lib/mail";
import { Fail, handle, json, readBody } from "@/lib/sv";
import { pageLink } from "@/lib/svAccount";
import { study } from "@/lib/svIdeas";
import { allOrders, moveOrder, ourView, type Order } from "@/lib/svOrder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Our own side: every order with its brief. Closed until ORDERS_KEY_HASH (the SHA-256 of our key) is set in Vercel. */
function ours(req: Request) {
  const want = Buffer.from(process.env.ORDERS_KEY_HASH || "", "hex");
  const given = /^Bearer (\S{32,200})$/.exec(req.headers.get("authorization") || "")?.[1];
  const closed = new Fail(404, "not_found", "Not found.");
  if (want.length !== 32 || !given) throw closed;
  if (!timingSafeEqual(createHash("sha256").update(given).digest(), want)) throw closed;
}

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
