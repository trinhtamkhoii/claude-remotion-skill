import { NextResponse } from "next/server";
import { clearViewer, unlinkDevice } from "@/lib/viewer";
import { body, creds } from "@/lib/viewerRoute";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { device } = creds(await body(req));
  if (device) await unlinkDevice(device);
  await clearViewer();
  return NextResponse.json({ ok: true });
}
