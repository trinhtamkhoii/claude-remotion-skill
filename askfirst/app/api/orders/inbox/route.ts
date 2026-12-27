import { originOf } from "@/lib/config";
import { mail } from "@/lib/mail";
import { handle, json, readBody } from "@/lib/sv";
import { pageLink } from "@/lib/svAccount";
import { addPaid, bundlesOf, creditNote, places } from "@/lib/svPlan";
import { markDone, owed, setupOf, waited, waiting } from "@/lib/svTeam";
import { study } from "@/lib/svIdeas";
import { learnOf, setNote, setPost } from "@/lib/svLearn";
import { allOrders, findOrder, moveOrder, ourView, saidOf, type Order } from "@/lib/svOrder";
import { ours } from "@/lib/svOurs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Each order with the customer's page and reels of its format to study. */
const full = (req: Request, o: Order) => ({ ...ourView(o), page: pageLink(originOf(req), o.uid, o.guest), study: study(o.concept) });

export async function GET(req: Request) {
  return handle(req, async () => {
    ours(req);
    if (new URL(req.url).searchParams.has("owed")) {
      const asked = new Set((await allOrders()).map((o) => o.uid));
      const jobs = (await owed(bundlesOf, saidOf)).map((j) => (asked.has(j.uid) ? j : { ...j, page: pageLink(originOf(req), j.uid, true) }));
      return json({ owed: jobs, waiting: await waiting(), places: await places() });
    }
    const orders = await allOrders();
    const learn = Object.fromEntries(await Promise.all([...new Set(orders.map((o) => o.uid))].map(async (uid) => [uid, await learnOf(uid)])));
    const credit = Object.fromEntries(await Promise.all(Object.keys(learn).map(async (uid) => [uid, await creditNote(uid).catch(() => undefined)])));
    const setup = Object.fromEntries(await Promise.all(Object.keys(learn).map(async (uid) => [uid, await setupOf(uid)])));
    return json({ orders: orders.map((o) => full(req, o)), learn, credit, setup });
  });
}

/** {id, step, stage?, video?, post?} or {id, change}: what the customer sees on their page. {id, paid} puts a chat payment on their account (Starter and Growth only), {id, posted} notes we posted it (refused without their yes and consent), {id, refused} gives back a video they still don't like after the redraw, {id, stats} and {id, learned} fill in what their posts did. mailed = they were emailed that it is ready. */
export async function POST(req: Request) {
  return handle(req, async () => {
    ours(req);
    const body = await readBody(req);
    if (body.done) {
      const uid = String(body.uid);
      await markDone(uid, body.done, await bundlesOf(uid));
      return json({ ok: true });
    }
    if (body.waited) return json({ ok: Boolean(await waited(body.waited)) });
    if (body.paid) {
      const found = await findOrder(body.id);
      await addPaid(found.uid, found.email, String(body.paid));
      return json({ order: full(req, found), added: true });
    }
    if (body.stats || typeof body.learned === "string") {
      const found = await findOrder(body.id);
      const stats = body.stats as Record<string, unknown> | undefined;
      const learn = stats ? await setPost(found.uid, stats.url, stats) : await setNote(found.uid, body.learned as string);
      if (!stats) { // writing the note is the numbers job (or the Starter review): tick it off
        const mine = await bundlesOf(found.uid);
        await markDone(found.uid, mine.some((p) => p !== "pack10") ? "numbers" : "review", mine);
      }
      return json({ order: full(req, found), learn: { [found.uid]: learn } });
    }
    const { order, ready } = await moveOrder(body);
    const kind = !ready ? "ready" : !order.paid ? "readyFree" : (await bundlesOf(order.uid)).includes("m60") ? "readyYes" : "ready";
    const mailed = ready && (await mail(order.email, kind, pageLink(originOf(req), order.uid, order.guest)));
    return json({ order: full(req, order), mailed });
  });
}
