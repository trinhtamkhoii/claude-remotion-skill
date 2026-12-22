import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";
import gallery from "@/lib/concept-gallery.json";
import { get as blobGet, put as blobPut } from "@vercel/blob";
import {
  CONCEPTS, CREDITS_PER_REEL, addOrder, addTask, claim, gateState, getJob, getTask, isOwner, isPipeline, loadAll, makeSession, newDeviceCode, newId, openTasks, productFromLink, put, saveJob, saveRules, saveTask, syncStore, today,
  type Job, type Plan,
} from "@/lib/organic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACCESS = process.env.BLOB_ACCESS === "public" ? "public" : "private"; // must match the Blob store's mode
const MAX_UPLOAD = 4.3 * 1024 * 1024; // a Vercel function takes at most 4.5 MB per request
const page = (msg: string, status: number) => new NextResponse(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><body style="font:16px system-ui;padding:40px 20px;max-width:420px;margin:auto"><b style="color:#ff2d6f">A</b> ${msg}`, { status, headers: { "content-type": "text/html; charset=utf-8" } });
const setCookie = (res: NextResponse, v: string) => res.cookies.set("af_s", v, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365, path: "/" });

/** One endpoint, ?a=<action>. Owner = signed-in cookie. Pipeline = Authorization: Bearer STUDIO_API_TOKEN (open jobs, job updates, post stats only). */
const out = (o: unknown, status = 200) => NextResponse.json(o, { status, headers: { "cache-control": "no-store" } });
const bad = (m: string, s = 400) => out({ error: m }, s);
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const url = (v: unknown) => { const s = str(v, 400); return /^https:\/\/[^\s]+$/.test(s) ? s : ""; };
const vurl = url;
const num = (v: unknown, max: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), max) : undefined; };
const cookie = (req: Request) => /(?:^|;\s*)af_s=([^;]+)/.exec(req.headers.get("cookie") || "")?.[1];
type Body = Record<string, unknown>;

/** Streams one blob as MP4 with Range support (iOS Safari needs 206). Callers decide who may see it. */
async function streamBlob(req: Request, path: string, cache: string) {
  const f = await blobGet(path, { access: ACCESS }).catch(() => null);
  if (!f || f.statusCode !== 200 || !f.stream) return bad("no video", 404);
  const buf = Buffer.from(await new Response(f.stream).arrayBuffer()), n = buf.length;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  const h: Record<string, string> = { "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": cache };
  if (m && (m[1] || m[2])) {
    const a0 = m[1] ? Math.min(Number(m[1]), n - 1) : Math.max(0, n - Number(m[2])), b0 = m[1] && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
    return new Response(new Uint8Array(buf.subarray(a0, b0 + 1)), { status: 206, headers: { ...h, "content-range": `bytes ${a0}-${b0}/${n}`, "content-length": String(b0 - a0 + 1) } });
  }
  return new Response(new Uint8Array(buf), { headers: { ...h, "content-length": String(n) } });
}

export async function GET(req: Request) {
  const a = new URL(req.url).searchParams.get("a");
  if (a === "auth") return out({ gate: await gateState(), owner: await isOwner(cookie(req)) });
  if (a === "claim") {
    const u = new URL(req.url);
    if (await isOwner(cookie(req))) return NextResponse.redirect(new URL("/studio", u.origin), 303);
    // GET only shows a button: link previews (iMessage, Slack, WhatsApp) fetch with GET and must not burn the code. POST signs in.
    const c = u.searchParams.get("c") || "";
    if (!/^[a-f0-9]{16,64}$/.test(c)) return page("This link is not valid.", 403);
    return page(`<h2 style="margin:12px 0">Sign in on this phone?</h2><form method="post" action="/studio/claim?c=${c}"><button style="width:100%;font:600 16px system-ui;padding:14px;border:0;border-radius:12px;background:#ff2d6f;color:#fff">Sign in on this phone</button></form>`, 200);
  }
  if (a === "video") {
    if (!(await isOwner(cookie(req)))) return bad("sign in", 401);
    const u = new URL(req.url);
    const j = await getJob(str(u.searchParams.get("id"), 40));
    if (!j?.blob) return bad("no video", 404);
    return streamBlob(req, j.blob, "private, max-age=3600");
  }
  if (a === "gallery") { // public: the proven-concepts list on the offer page (only these fields, only Instagram links)
    const g = (gallery as Record<string, string>[]).filter((x) => /^https:\/\/www\.instagram\.com\/[\w.]+\/(reel|p)\/[\w-]+\/?$/.test(x.url || "") && /^[\w-]{1,40}$/.test(x.id || ""));
    return NextResponse.json(g.map((x) => ({ id: x.id, url: x.url, account: x.account, views: x.views, category: x.category, hook: x.hook, structure: x.structure })), { headers: { "cache-control": "public, max-age=300" } });
  }
  if (a === "sample") { // public on purpose, for the offer page: serves ONLY the one sample job's video, whatever the query says
    const j = await getJob("glowskate-v1-us");
    if (!j?.blob) return bad("no video", 404);
    // private: with "public" Vercel's cache answers Range requests with the whole file, which iPhones can't play
    return streamBlob(req, j.blob, "private, max-age=3600");
  }
  if (a === "open") {
    if (!isPipeline(req)) return bad("unauthorized", 401);
    const all = await loadAll();
    return out({ jobs: all.jobs.filter((j) => j.status === "planned" || j.status === "making" || j.status === "fix"), tasks: await openTasks(), rules: all.rules });
  }
  if (a === "state") {
    if (!(await isOwner(cookie(req)))) return bad("sign in", 401);
    const all = await loadAll();
    return out({ ...all, today: today(), perReel: CREDITS_PER_REEL, concepts: CONCEPTS, pipeline: true, storage: !!process.env.BLOB_READ_WRITE_TOKEN, shopify: false });
  }
  return bad("unknown action", 404);
}

export async function POST(req: Request) {
  const a = new URL(req.url).searchParams.get("a");
  if (!getRedis()) return bad("The database is not connected.", 503);
  if (a === "claim") {
    const u = new URL(req.url);
    if (await isOwner(cookie(req))) return NextResponse.redirect(new URL("/studio", u.origin), 303);
    const session = await makeSession(); // made first, so a failure here can't burn the code; the session is a signed cookie, nothing stored to undo
    const r = await claim(u.searchParams.get("c") || "");
    if (r === "ok") { const res = NextResponse.redirect(new URL("/studio", u.origin), 303); setCookie(res, session); return res; }
    return page(r === "used" ? "This owner link was already used. Ask for a new one." : r === "slow" ? "Too many tries. Wait 15 minutes." : r === "down" ? "The database is not connected." : "This link is not valid.", r === "used" ? 410 : 403);
  }
  if (a === "upload") {
    if (!isPipeline(req)) return bad("unauthorized", 401);
    if (!process.env.BLOB_READ_WRITE_TOKEN) return bad("Video storage is not connected yet.", 503);
    const j = await getJob(str(new URL(req.url).searchParams.get("id"), 40));
    if (!j) return bad("no such job", 404);
    if (Number(req.headers.get("content-length") || 0) > MAX_UPLOAD) return bad("File over 4.3 MB: re-encode smaller for the web preview.", 413);
    const buf = Buffer.from(await req.arrayBuffer());
    if (buf.length > MAX_UPLOAD) return bad("File over 4.3 MB: re-encode smaller for the web preview.", 413);
    if (buf.length < 1000 || buf.subarray(4, 8).toString() !== "ftyp") return bad("Send an MP4 as the raw request body.");
    const r = await blobPut(`studio/${j.id}-${newId()}.mp4`, buf, { access: ACCESS, contentType: "video/mp4" });
    j.blob = r.pathname;
    j.videoUrl = undefined;
    await saveJob(j);
    return out({ job: j });
  }
  const b = (await req.json().catch(() => ({}))) as Body;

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
    if (typeof b.blob === "string" && /^studio\/[\w.-]+\.mp4$/.test(b.blob)) j.blob = b.blob;
    if (b.videoUrl !== undefined) { const v = vurl(b.videoUrl); if (!v) return bad("videoUrl must be https"); j.videoUrl = v; }
    if (b.gate && typeof b.gate === "object") {
      const g: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(b.gate as Body).slice(0, 60)) g[k.slice(0, 300)] = v === true;
      j.gate = g;
    }
    await saveJob(j);
    return out({ job: j });
  }
  if (a === "order" && pipe) {
    const id = str(b.sessionId, 120), amt = Number(b.amount);
    if (!/^[\w-]{6,120}$/.test(id)) return bad("sessionId required");
    const o = { id, email: str(b.email, 120), link: url(b.productLink) || str(b.productLink, 300), market: str(b.market, 30), amount: Number.isFinite(amt) && amt >= 0 ? Math.round(amt * 100) / 100 : 0, at: Date.now() };
    const fresh = await addOrder(o);
    return out({ order: o, duplicate: !fresh });
  }
  if (a === "task" && pipe) {
    const t = await getTask(str(b.id, 80));
    if (!t) return bad("no such task", 404);
    const all = await loadAll();
    const add = (Array.isArray(b.refs) ? (b.refs as Body[]) : []).filter((r) => url(r.url)).slice(0, 20).map((r) => ({ id: newId(), type: str(r.type, 60) || t.product, url: url(r.url), account: str(r.account, 60), views: str(r.views, 20), hook: str(r.hook, 200), parts: str(r.parts, 600) }));
    if (add.length) await put("library", [...all.library, ...add]);
    if (b.done === true) { t.done = true; await saveTask(t); }
    return out({ task: t, added: add.length });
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

  if (a === "device-link") return out({ url: `${new URL(req.url).origin}/studio/claim?c=${await newDeviceCode()}`, minutes: 15 });
  if (a === "add-product") {
    try {
      const p = await productFromLink(str(b.url, 600));
      const i = all.products.findIndex((x) => x.id === p.id || x.url === p.url);
      const products = i >= 0 ? all.products.map((x, k) => (k === i ? { ...x, ...p, id: x.id, make: true } : x)) : [...all.products, p];
      await put("products", products);
      return out({ product: products[i >= 0 ? i : products.length - 1], products });
    } catch (e) { return bad(e instanceof Error ? e.message : "Could not read that link."); }
  }
  if (a === "make-reels") {
    const p = all.products.find((x) => x.id === str(b.productId, 100));
    if (!p) return bad("Pick a product first.");
    const ids = (Array.isArray(b.concepts) ? (b.concepts as unknown[]) : []).filter((c) => CONCEPTS.some((k) => k.id === c)) as string[];
    if (!ids.length) return bad("Pick at least one concept.");
    const n = Math.max(1, Math.min(10, Number(b.count) | 0 || 1));
    for (let i = 0; i < n; i++) {
      const c = CONCEPTS.find((k) => k.id === ids[i % ids.length]) as (typeof CONCEPTS)[number];
      await saveJob({ id: newId(), productId: p.id, product: p.title, link: p.url, market: all.plan.market, day: today(), time: all.plan.times[i % all.plan.times.length] || "12:00", status: "making", conceptId: c.id, conceptName: c.name, hook: c.hook.replace("{p}", p.title), created: Date.now() + i });
    }
    await addTask({ id: "find-" + p.id, type: "find-reels", productId: p.id, product: p.title, url: p.url, note: "Find product-specific reels with 1M+ views for this product and send them with the task action (refs).", done: false, created: Date.now() });
    return out({ made: n });
  }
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
