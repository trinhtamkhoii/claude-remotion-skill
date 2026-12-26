import { createHash, timingSafeEqual } from "crypto";
import { Fail } from "@/lib/sv";

/** Lets only us in: closed until ORDERS_KEY_HASH (the SHA-256 of our key) is set in Vercel. */
export function ours(req: Request) {
  const want = Buffer.from(process.env.ORDERS_KEY_HASH || "", "hex");
  const given = /^Bearer (\S{32,200})$/.exec(req.headers.get("authorization") || "")?.[1];
  const closed = new Fail(404, "not_found", "Not found.");
  if (want.length !== 32 || !given) throw closed;
  if (!timingSafeEqual(createHash("sha256").update(given).digest(), want)) throw closed;
}
