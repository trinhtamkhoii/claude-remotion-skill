import { NextResponse } from "next/server";
import { getStore, today } from "@/lib/store";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WHO = ["myself", "parent", "other"] as const;

export async function POST(req: Request) {
  let body: { email?: unknown; who?: unknown; source?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Please try again." }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }
  const who = WHO.includes(body.who as (typeof WHO)[number]) ? (body.who as string) : "other";
  const source = typeof body.source === "string" ? body.source.slice(0, 40) : "page";

  const store = getStore();
  const vid = await getVisitorId();
  const existing = await store.hgetall("signups");
  if (!existing[email]) {
    await store.hset("signups", email, { who, source, date: today(), visitor: vid });
    await store.incr("signups:total");
    await store.incr(`signups:day:${today()}`);
    await store.incr(`signups:who:${who}`);
  }
  await store.incr(`signedup:${vid}`);
  return NextResponse.json({ ok: true });
}
