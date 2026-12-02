import { NextResponse } from "next/server";
import { originOf } from "@/lib/config";
import { createFamily, familiesOf } from "@/lib/family";
import { getSessionEmail } from "@/lib/session";
import { getUser, hasPlan } from "@/lib/users";

export const runtime = "nodejs";

/** A signed-in child with a plan creates a link for a parent's phone. */
export async function POST(req: Request) {
  const email = await getSessionEmail();
  if (!email) return NextResponse.json({ needLogin: true }, { status: 401 });
  if (!hasPlan(await getUser(email))) return NextResponse.json({ needTrial: true }, { status: 402 });

  let body: { parentName?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    /* default name */
  }
  const parentName =
    (typeof body.parentName === "string" ? body.parentName.trim().replace(/[<>]/g, "").slice(0, 30) : "") || "Mum";
  if ((await familiesOf(email)).length >= 2) {
    return NextResponse.json({ error: "Your plan covers 2 parents. Use the links you already made." }, { status: 400 });
  }
  const fam = await createFamily(email, parentName);
  return NextResponse.json({ link: `${originOf(req)}/f/${fam.id}`, parentName });
}
