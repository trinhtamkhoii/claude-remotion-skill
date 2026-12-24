import { createHash, timingSafeEqual } from "crypto";
import { Fail, handle, json, readBody } from "@/lib/sv";
import { allOrders, moveOrder } from "@/lib/svOrder";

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

export async function GET(req: Request) {
  return handle(req, async () => {
    ours(req);
    return json({ orders: await allOrders() });
  });
}

/** {id, step, video?}: what the customer sees on their order page. */
export async function POST(req: Request) {
  return handle(req, async () => {
    ours(req);
    return json({ order: await moveOrder(await readBody(req)) });
  });
}
