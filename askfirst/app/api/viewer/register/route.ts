import { NextResponse } from "next/server";
import { accountWallet, register, setViewer } from "@/lib/viewer";
import { shieldRedis } from "@/lib/shield";

const SIGNUP_BONUS = Number(process.env.SIGNUP_BONUS ?? 20);
import { body, creds, linked } from "@/lib/viewerRoute";

export const runtime = "nodejs";

/** POST /api/viewer/register { email, password, device } -> create account, sign in, save this device's credits to it. */
export async function POST(req: Request) {
  const { email, password, device } = creds(await body(req));
  if (!email) return NextResponse.json({ error: "Please check your email address." }, { status: 400 });
  if (password.length < 6 || password.length > 200) return NextResponse.json({ error: "Use at least 6 characters for your password." }, { status: 400 });
  const r = await register(email, password);
  if (r === "exists") return NextResponse.json({ error: "You already have an account. Log in instead.", exists: true }, { status: 409 });
  if (r === "down") return NextResponse.json({ error: "Please try again in a minute." }, { status: 503 });
  await setViewer(email);
  // Welcome bonus: once per device, so new accounts can't farm credits.
  const rd = shieldRedis();
  let bonus = 0;
  if (rd && device && SIGNUP_BONUS > 0 && (await rd.set(`dev:${device}:bonus`, 1, { nx: true }))) {
    await rd.incrby(`wal:${accountWallet(email)}:bal`, SIGNUP_BONUS);
    bonus = SIGNUP_BONUS;
  }
  return linked(email, device, { bonus });
}
