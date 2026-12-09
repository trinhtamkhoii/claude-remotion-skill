import { NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { getRedis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Episode comments. Real viewers only (pinned team / character lines live in catalog.json, labelled).
 * GET  /api/comments?k=series-1&sort=top|new&device=...   -> { total, items: [{ id, t, name, side, likes, liked }] }
 * GET  /api/comments?k=series-1&n=1                       -> { total }
 * POST /api/comments { k, t, device }                      -> post a comment (1 per 20 s, 30 per day)
 * POST /api/comments { k, id, action: "like"|"report", device }
 * The side badge (⬅ / ➡) comes from the viewer's real vote on that episode. 3 reports hide a comment.
 * Keys: cmh:{k} hash id->json, cm:{k} list (newest first), cmz:{k} zset likes, cml:{id} likers, cmr:{id} reporters, cmx:{k} hidden ids.
 */
const K_RE = /^[a-z0-9-]{1,60}$/;
const DEV_RE = /^[a-zA-Z0-9-]{8,64}$/;
const ID_RE = /^[a-f0-9]{12}$/;
const KEEP = 500;
const BLOCK = [
  /https?:|www\.|\.(com|net|org|io|ly|gg|me)\b/i, // links
  /@[a-z0-9_.]{2,}|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, // handles and emails
  /(\d[\s-]?){7,}/, // phone numbers
  /\b(fuck\w*|shit\w*|bitch\w*|cunt\w*|nigg\w*|fag\w*|retard\w*|slut\w*|whore\w*|porn\w*|nudes?|sex\w*|kys|kill yourself)\b/i,
];

type Stored = { id: string; t: string; name: string; side: "a" | "b" | null; at: number };

const hashDev = (d: string) => createHash("sha256").update("cm:" + d).digest("hex");
const nameFor = (h: string) => "Viewer " + (parseInt(h.slice(0, 6), 16) % 9000 + 1000);

export async function GET(req: Request) {
  const u = new URL(req.url);
  const k = u.searchParams.get("k") || "";
  if (!K_RE.test(k)) return NextResponse.json({ error: "bad key" }, { status: 400 });
  const r = getRedis();
  if (!r) return NextResponse.json({ total: 0, items: [] });
  const [all, hidden] = await Promise.all([r.hlen(`cmh:${k}`), r.scard(`cmx:${k}`)]);
  const total = Math.max(0, (Number(all) || 0) - (Number(hidden) || 0));
  if (u.searchParams.get("n") === "1") return NextResponse.json({ total });

  const sort = u.searchParams.get("sort") === "new" ? "new" : "top";
  const ids: string[] =
    sort === "new"
      ? ((await r.lrange(`cm:${k}`, 0, 119)) as string[])
      : ((await r.zrange(`cmz:${k}`, 0, 119, { rev: true })) as string[]);
  if (!ids.length) return NextResponse.json({ total, items: [] });

  const device = u.searchParams.get("device") || "";
  const dh = DEV_RE.test(device) ? hashDev(device) : "";
  const hid = new Set(((await r.smembers(`cmx:${k}`)) as string[]) || []);
  const show = ids.filter((id) => !hid.has(id)).slice(0, 100);
  if (!show.length) return NextResponse.json({ total, items: [] });

  const p = r.pipeline();
  p.hmget(`cmh:${k}`, ...show);
  show.forEach((id) => p.zscore(`cmz:${k}`, id));
  if (dh) show.forEach((id) => p.sismember(`cml:${id}`, dh));
  const res = (await p.exec()) as unknown[];
  const raw = (res[0] || {}) as Record<string, unknown>;
  const items = show
    .map((id, i) => {
      const v = raw[id];
      if (!v) return null;
      const c = (typeof v === "string" ? JSON.parse(v) : v) as Stored;
      return {
        id,
        t: c.t,
        name: c.name,
        side: c.side,
        likes: Number(res[1 + i]) || 0,
        liked: dh ? Number(res[1 + show.length + i]) === 1 : false,
      };
    })
    .filter(Boolean);
  return NextResponse.json({ total, items });
}

export async function POST(req: Request) {
  let body: { k?: string; t?: string; id?: string; action?: string; device?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const k = String(body.k || "");
  const device = String(body.device || "");
  if (!K_RE.test(k) || !DEV_RE.test(device)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const r = getRedis();
  if (!r) return NextResponse.json({ error: "Comments are offline right now." }, { status: 503 });
  const dh = hashDev(device);

  // like / report
  if (body.action === "like" || body.action === "report") {
    const id = String(body.id || "");
    if (!ID_RE.test(id) || !(await r.hexists(`cmh:${k}`, id))) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (body.action === "report") {
      await r.sadd(`cmr:${id}`, dh);
      if ((Number(await r.scard(`cmr:${id}`)) || 0) >= 3) await r.sadd(`cmx:${k}`, id);
      return NextResponse.json({ ok: true });
    }
    const added = Number(await r.sadd(`cml:${id}`, dh)) === 1;
    if (!added) await r.srem(`cml:${id}`, dh);
    const likes = Number(await r.zincrby(`cmz:${k}`, added ? 1 : -1, id)) || 0;
    return NextResponse.json({ ok: true, liked: added, likes: Math.max(0, likes) });
  }

  // new comment
  const t = String(body.t || "").replace(/\s+/g, " ").trim();
  if (t.length < 2 || t.length > 200) return NextResponse.json({ error: "Comments are 2 to 200 characters." }, { status: 400 });
  if (BLOCK.some((re) => re.test(t))) return NextResponse.json({ error: "Please keep it kind, with no links or personal info." }, { status: 400 });
  if (!(await r.set(`cmrl:${dh}`, 1, { ex: 20, nx: true }))) return NextResponse.json({ error: "Slow down a little. Try again in a few seconds." }, { status: 429 });
  const dayKey = `cmday:${dh}:${new Date().toISOString().slice(0, 10)}`;
  const n = Number(await r.incr(dayKey)) || 0;
  if (n === 1) await r.expire(dayKey, 86400);
  if (n > 30) return NextResponse.json({ error: "That's enough comments for today. Come back tomorrow." }, { status: 429 });

  const [va, vb] = await Promise.all([r.sismember(`vote:${k}:a`, device), r.sismember(`vote:${k}:b`, device)]);
  const side: "a" | "b" | null = Number(va) === 1 ? "a" : Number(vb) === 1 ? "b" : null;
  const id = randomBytes(6).toString("hex");
  const c: Stored = { id, t, name: nameFor(dh), side, at: Date.now() };
  await r.hset(`cmh:${k}`, { [id]: JSON.stringify(c) });
  await r.lpush(`cm:${k}`, id);
  await r.zadd(`cmz:${k}`, { score: 0, member: id });
  // keep the newest KEEP comments per episode
  const old = (await r.lrange(`cm:${k}`, KEEP, -1)) as string[];
  if (old.length) {
    await r.ltrim(`cm:${k}`, 0, KEEP - 1);
    await r.hdel(`cmh:${k}`, ...old);
    await r.zrem(`cmz:${k}`, ...old);
  }
  return NextResponse.json({ ok: true, id });
}
