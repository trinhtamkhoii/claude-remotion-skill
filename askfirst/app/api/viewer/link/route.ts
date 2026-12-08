import { NextResponse } from "next/server";
import { getViewer } from "@/lib/viewer";
import { body, creds, linked } from "@/lib/viewerRoute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/viewer/link { device } -> after Google sign-in, attach this device to the account wallet. */
export async function POST(req: Request) {
  const { device } = creds(await body(req));
  const email = await getViewer();
  if (!email) return NextResponse.json({ signedIn: false });
  return linked(email, device);
}
