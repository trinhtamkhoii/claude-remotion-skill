import { cleanEmail, originOf } from "@/lib/config";
import { mail, mailOn } from "@/lib/mail";
import { Fail, K, bump, day, handle, ipHash, json, readBody } from "@/lib/sv";
import { emailHash, enter, guestId, pageLink } from "@/lib/svAccount";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST {key}: open a private page from its link. POST {email}: send that link again (only when email is switched on). */
export async function POST(req: Request) {
  return handle(req, async () => {
    const b = await readBody(req);
    if (b.key) {
      const got = await enter(b.key, b.switch === true);
      if (got === "bad") throw new Fail(401, "bad_link", "That link is old or not complete.");
      return json(got === "ok" ? { ok: true } : got);
    }
    const email = cleanEmail(b.email);
    if (!email) throw new Fail(400, "bad_email", "Please check your email address.");
    if (!mailOn()) return json({ sent: false });
    if ((await bump(K(`resend:${ipHash(req)}:${day()}`), 172800)) > 3) throw new Fail(429, "slow_down", "Too many tries today.");
    // and per mailbox, so nobody can fill someone's inbox from many networks
    if ((await bump(K(`resend:em:${emailHash(email)}:${day()}`), 172800)) > 3) return json({ sent: true });
    const uid = await guestId(email);
    if (uid) await mail(email, "link", pageLink(originOf(req), uid, true));
    return json({ sent: true }); // the same answer whether or not we know the address
  });
}
