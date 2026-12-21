import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";
import {
  CREDITS_PER_REEL, gateState, getJob, isOwner, isPipeline, loadAll, makeSession, newId, put, saveJob, saveRules, signIn, syncStore, today,
  type Job, type Plan,
} from "@/lib/organic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One endpoint, ?a=<action>. Owner = signed-in cookie. Pipeline = Authorization: Bearer STUDIO_API_TOKEN (open jobs, job updates, post stats only). */
const out = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: { "cache-control": "no-store" } });
const bad = (m: string, s = 400) => out({ error: m }, s);
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const url = (v: unknown) => { const s = str(v, 400); return /^https:\/\/[^\s]+$/.test(s) ? s : ""; };
const vurl = (v: unknown) => { const s = str(v, 400); return /^https:\/\/[^\s]+$/.test(s) || /^\/studio\/queue\/[\w.-]+\.mp4$/.test(s) ? s : ""; };
const num = (v: unknown, max: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), max) : undefined; };
const cookie = (req: Request) => /(?:^|;\s*)af_s=([^;]+)/.exec(req.headers.get("cookie") || "")?.[1];
type Body = Record<string, unknown>;

export async function GET(req: Request) {
  const a = new URL(req.url).searchParams.get("a");
  if (a === "auth") return out({ gate: await gateState(), owner: await isOwner(cookie(req)) });
  if (a === "open") {
    if (!isPipeline(req)) return bad("unauthorized", 401);
    const all = await loadAll();
    return out({ jobs: all.jobs.filter((j) => j.status === "planned" || j.status === "making" || j.status === "fix"), rules: all.rules });
  }
  if (a === "state") {
    if (!(await isOwner(cookie(req)))) return bad("sign in", 401);
    const all = await loadAll();
    return out({ ...all, today: today(), perReel: CREDITS_PER_REEL, pipeline: !!process.env.STUDIO_API_TOKEN, storage: !!process.env.BLOB_READ_WRITE_TOKEN, shopify: false });
  }
  return bad("unknown action", 404);
}

export async function POST(req: Request) {
  const a = new URL(req.url).searchParams.get("a");
  const b = (await req.json().catch(() => ({}))) as Body;
  if (!getRedis()) return bad("The database is not connected.", 503);

  if (a === "login") {
    const r = await signIn(str(b.key, 200));
    if (r === "short") return bad("Choose a password of at least 10 characters. You set it now, and it is stored hashed.");
    if (r === "slow") return bad("Too many tries. Wait 15 minutes.", 429);
    if (r !== "ok") return bad("Wrong password.", 401);
    const res = out({ ok: true });
    res.cookies.set("af_s", await makeSession(), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 90, path: "/" });
    return res;
  }
  if (a === "logout") { const res = out({ ok: true }); res.cookies.delete("af_s"); return res; }

  const owner = await isOwner(cookie(req));
  const pipe = isPipeline(req);

  /* --- pipeline (Mac) --- */
  if (a === "job" && pipe) {
    const j = await getJob(str(b.id, 40));
    if (!j) return bad("no such job", 404);
    if (b.status === "making" || b.status === "ready") j.status = b.status;
    if (typeof b.hook === "string") j.hook = str(b.hook, 200);
    if (typeof b.caption === "string") j.caption = str(b.caption, 2200);
    if (typeof b.hashtags === "string") j.hashtags = str(b.hashtags, 300);
    if (typeof b.location === "string") j.location = str(b.location, 100);
    if (typeof b.note === "string") j.note = str(b.note, 600);
    if (b.videoUrl !== undefined) { const v = vurl(b.videoUrl); if (!v) return bad("videoUrl must be https"); j.videoUrl = v; }
    if (b.gate && typeof b.gate === "object") {
      const g: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(b.gate as Body).slice(0, 60)) g[k.slice(0, 300)] = v === true;
      j.gate = g;
    }
    await saveJob(j);
    return out({ job: j });
  }
  if (a === "balance" && (pipe || owner)) {
    const all = await loadAll();
    const n = num(b.balance, 10_000_000);
    if (n === undefined) return bad("balance must be a number");
    const plan: Plan = { ...all.plan, balance: n, balanceAt: Date.now() };
    await put("plan", plan);
    return out({ plan });
  }
  if (a === "posted" && (pipe || owner)) {
    const j = await getJob(str(b.id, 40));
    if (!j) return bad("no such job", 404);
    const p = (b.posts || {}) as Body, s = (b.stats || {}) as Body;
    const posts = { ig: url(p.ig) || j.posts?.ig, fb: url(p.fb) || j.posts?.fb, yt: url(p.yt) || j.posts?.yt };
    j.posts = posts;
    if (posts.ig || posts.fb || posts.yt) j.status = "posted";
    const st = { ...j.stats };
    for (const k of ["views", "likes", "comments", "clicks", "orders"] as const) { const n = num(s[k], 1e10); if (n !== undefined) st[k] = n; }
    st.at = Date.now();
    j.stats = st;
    await saveJob(j);
    return out({ job: j });
  }

  /* --- owner only --- */
  if (!owner) return bad("sign in", 401);
  const all = await loadAll();

  if (a === "store-sync") {
    try { const products = await syncStore(all.products); if (products.length) await put("products", products); return out({ products }); }
    catch { return bad("Could not read the store right now."); }
  }
  if (a === "product") {
    const id = str(b.id, 80);
    const products = all.products.map((p) => (p.id === id ? { ...p, make: b.make === true ? true : b.make === false ? false : p.make } : p));
    await put("products", products);
    return out({ products });
  }
  if (a === "ref-add") {
    const u = url(b.url);
    if (!u) return bad("Paste the reel link (https://…).");
    const library = [...all.library, { id: newId(), type: str(b.type, 60) || "Other", url: u, account: str(b.account, 60), views: str(b.views, 20), hook: str(b.hook, 200), parts: str(b.parts, 600) }];
    await put("library", library);
    return out({ library });
  }
  if (a === "ref-del") {
    const library = all.library.filter((r) => r.id !== str(b.id, 40));
    await put("library", library);
    return out({ library });
  }
  if (a === "rules") {
    const gate = Array.isArray(b.gate) ? (b.gate as unknown[]).map((g) => str(g, 300)).filter(Boolean) : all.rules.gate;
    const rules = await saveRules(str(b.rules, 8000) || all.rules.rules, gate, all.rules);
    return out({ rules, versions: all.versions + 1 });
  }
  if (a === "plan") {
    const perDay: Record<string, number> = {};
    for (const [k, v] of Object.entries((b.perDay || {}) as Body).slice(0, 100)) perDay[k.slice(0, 80)] = Math.max(0, Math.min(10, Number(v) | 0));
    const times = Array.isArray(b.times) ? (b.times as unknown[]).map((t) => str(t, 5)).filter((t) => /^\d{2}:\d{2}$/.test(t)).slice(0, 10) : all.plan.times;
    const plan: Plan = { ...all.plan, market: str(b.market, 30) || all.plan.market, times: times.length ? times : all.plan.times, perDay };
    await put("plan", plan);
    return out({ plan });
  }
  if (a === "make-jobs") {
    const day = today(), made: Job[] = [];
    for (const p of all.products.filter((p) => p.make)) {
      const want = all.plan.perDay[p.id] || 0;
      const have = all.jobs.filter((j) => j.productId === p.id && j.day === day && j.status !== "skipped" && !j.copyOf).length;
      for (let i = have; i < want; i++) {
        const j: Job = { id: newId(), productId: p.id, product: p.title, link: p.url, market: all.plan.market, day, time: all.plan.times[i % all.plan.times.length] || "12:00", status: "planned", created: Date.now() + i };
        await saveJob(j);
        made.push(j);
      }
    }
    return out({ made: made.length });
  }
  if (a === "decide") {
    const j = await getJob(str(b.id, 40));
    if (!j) return bad("no such job", 404);
    const d = b.decision;
    if (d === "approve") j.status = "approved";
    else if (d === "fix") { j.status = "fix"; j.note = str(b.note, 600) || j.note; }
    else if (d === "skip") j.status = "skipped";
    else if (d === "undo") j.status = j.videoUrl ? "ready" : "planned";
    else return bad("bad decision");
    await saveJob(j);
    return out({ job: j });
  }
  if (a === "more") {
    const src = await getJob(str(b.id, 40));
    if (!src) return bad("no such job", 404);
    const n = Math.max(1, Math.min(Number(b.n) | 0 || 3, 5));
    for (let i = 0; i < n; i++) await saveJob({ id: newId(), productId: src.productId, product: src.product, link: src.link, market: src.market, day: today(), time: all.plan.times[i % all.plan.times.length] || "12:00", status: "planned", hook: src.hook, copyOf: src.id, created: Date.now() + i });
    return out({ made: n });
  }
  return bad("unknown action", 404);
}
