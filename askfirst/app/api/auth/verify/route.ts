import { NextResponse } from "next/server";
import { originOf, safeNext } from "@/lib/config";
import { getStore } from "@/lib/store";
import { setSession } from "@/lib/session";
import { signIn } from "@/lib/users";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

/** The link from the sign-in email. */
export async function GET(req: Request) {
  const origin = originOf(req);
  const token = new URL(req.url).searchParams.get("token");
  const saved = token ? await getStore().take(`login:${token}`) : null;
  if (!saved || typeof saved.email !== "string") {
    return NextResponse.redirect(`${origin}/?login=expired`);
  }
  await signIn(saved.email, "email", undefined, await getVisitorId());
  await setSession(saved.email);
  return NextResponse.redirect(`${origin}${safeNext(saved.next)}`);
}
