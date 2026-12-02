import { NextResponse } from "next/server";
import { originOf } from "@/lib/config";
import { getFamily } from "@/lib/family";
import { getStore } from "@/lib/store";
import { setFamilyId } from "@/lib/visitor";

export const runtime = "nodejs";

/** The link a child sends to their parent. Opening it once covers that phone. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const origin = originOf(req);
  const fam = await getFamily(id);
  if (!fam) return NextResponse.redirect(`${origin}/?family=invalid`);
  await setFamilyId(fam.id);
  await getStore().sadd("families:opened", fam.id);
  return NextResponse.redirect(`${origin}/?welcome=1`);
}
