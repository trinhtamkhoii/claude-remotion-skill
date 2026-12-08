import { NextResponse } from "next/server";
import { login, setViewer } from "@/lib/viewer";
import { body, creds, linked } from "@/lib/viewerRoute";

export const runtime = "nodejs";

/** POST /api/viewer/login { email, password, device } */
export async function POST(req: Request) {
  const { email, password, device } = creds(await body(req));
  if (!email || !password) return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
  const r = await login(email, password);
  if (r === "slow") return NextResponse.json({ error: "Too many tries. Wait 15 minutes." }, { status: 429 });
  if (r === "down") return NextResponse.json({ error: "Please try again in a minute." }, { status: 503 });
  if (r !== "ok") return NextResponse.json({ error: "Wrong email or password." }, { status: 401 });
  await setViewer(email);
  return linked(email, device);
}
