// GET /api/read?url=... (their site) or ?link=...&link=... (their social pages). The reading itself lives in lib/reader.ts.
import { ReadError, readLinks, readSite } from "@/lib/reader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

/* ---------------------------------------------------------------- route */
// Rate limit: 10 a minute and 60 an hour per address, held in memory.
// Honest limit: on serverless each instance has its own memory and forgets on cold start, so a determined
// caller gets far more than this, and it cannot stop many addresses at once. It only slows casual hammering.
// Before real traffic, add a shared counter (the project already has Upstash) or a Vercel Firewall rule.
const hits = new Map<string, number[]>();

function allowed(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const seen = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  const ok = seen.length < 60 && seen.filter((t) => now - t < 60_000).length < 10;
  if (ok) seen.push(now);
  hits.set(ip, seen);
  return ok;
}

const reply = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export async function GET(req: Request) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return reply(403, { error: "Not allowed from another website." });
  // Vercel sets these headers itself; behind any other proxy they can be faked.
  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (!allowed(ip)) return reply(429, { error: "Too many tries. Wait a minute and try again." });
  try {
    const q = new URL(req.url).searchParams;
    if (q.has("link")) return reply(200, { links: await readLinks(q.getAll("link")) });
    return reply(200, await readSite(q.get("url") ?? ""));
  } catch (e) {
    if (e instanceof ReadError) return reply(e.status, { error: e.message });
    return reply(502, { error: "We couldn't read that website." });
  }
}
