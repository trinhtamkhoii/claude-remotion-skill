import { NextResponse } from "next/server";
import { cleanEmail, originOf, planLimits } from "@/lib/config";
import { createFamily, familiesOf, familyByParentEmail, getFamily, updateFamily } from "@/lib/family";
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
  const user = await getUser(email);
  const max = planLimits(user?.tier).parents;
  if ((await familiesOf(email)).length >= max) {
    return NextResponse.json(
      { error: max === 1 ? "Your plan covers 1 parent. Switch to Family to add more." : `Your plan covers ${max} parents.` },
      { status: 400 },
    );
  }
  const fam = await createFamily(email, parentName);
  return NextResponse.json({ link: `${originOf(req)}/f/${fam.id}`, parentName });
}

/** The child sets the family safe word or the parent's email address (for forwarding emails to check@). */
export async function PATCH(req: Request) {
  const email = await getSessionEmail();
  if (!email) return NextResponse.json({ needLogin: true }, { status: 401 });
  let body: { id?: unknown; safeWord?: unknown; parentEmail?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Please try again." }, { status: 400 });
  }
  const fam = await getFamily(body.id);
  if (!fam || fam.ownerEmail !== email) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const changes: { safeWord?: string; parentEmail?: string } = {};
  if (typeof body.safeWord === "string") changes.safeWord = body.safeWord.replace(/[<>]/g, "").trim().slice(0, 40);
  if (typeof body.parentEmail === "string") {
    if (body.parentEmail.trim() === "") changes.parentEmail = "";
    else {
      const pe = cleanEmail(body.parentEmail);
      if (!pe) return NextResponse.json({ error: "That email address doesn't look right." }, { status: 400 });
      const other = await familyByParentEmail(pe);
      if (other && other.id !== fam.id) return NextResponse.json({ error: "That email is already used by another family." }, { status: 400 });
      changes.parentEmail = pe;
    }
  }
  await updateFamily(fam, changes);
  return NextResponse.json({ ok: true });
}
