import { NextResponse } from "next/server";
import { MEDIA } from "@/lib/media";
import { canWatch, DEV_RE, KEY_RE } from "@/lib/wallet";

import { walletFor } from "@/lib/viewer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/play?key=silent-wife:4&b=a&device=... -> redirect to the episode file (branch a or b) if this device may watch it. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const key = u.searchParams.get("key") || "", device = u.searchParams.get("device") || "";
  if (!KEY_RE.test(key) || !DEV_RE.test(device)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const b = u.searchParams.get("b") === "b" ? "b" : "a";
  const src = MEDIA[`${key}:${b}`] || MEDIA[`${key}:a`] || MEDIA[key];
  if (!src) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await canWatch(await walletFor(device), key))) return NextResponse.json({ error: "locked" }, { status: 402 });
  return NextResponse.redirect(new URL(src, u.origin), { status: 302, headers: { "Cache-Control": "private, no-store" } });
}
