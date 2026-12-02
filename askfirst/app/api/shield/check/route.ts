import { NextResponse } from "next/server";
import { checkHost, HOST_RE, shieldRedis } from "@/lib/shield";

export const runtime = "nodejs";

const CORS = { "Access-Control-Allow-Origin": "*" };

/** Is this website safe? Called by the AskFirst Shield extension with a website name only. */
export async function GET(req: Request) {
  const host = (new URL(req.url).searchParams.get("h") ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!HOST_RE.test(host)) return NextResponse.json({ level: "ok" }, { headers: CORS });

  // Simple abuse limit: 600 lookups per hour per network address.
  const r = shieldRedis();
  if (r) {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const key = `shield:rl:${ip}:${new Date().toISOString().slice(0, 13)}`;
    const n = await r.incr(key);
    if (n === 1) await r.expire(key, 3600);
    if (n > 600) return NextResponse.json({ level: "ok" }, { status: 429, headers: CORS });
    await r.incr("shield:checks:total");
  }
  const result = await checkHost(host);
  return NextResponse.json(result, { headers: { ...CORS, "Cache-Control": "public, s-maxage=3600" } });
}
