import { NextResponse } from "next/server";
import { getStore, today } from "@/lib/store";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

/** Counts page visits: unique visitors per day and returning visitors. */
export async function POST() {
  const store = getStore();
  const vid = await getVisitorId();
  await store.incr(`visits:day:${today()}`);
  await store.sadd(`visitors:day:${today()}`, vid);
  await store.sadd("visitors:all", vid);
  await store.sadd(`visitdays:${vid}`, today());
  return NextResponse.json({ ok: true });
}
