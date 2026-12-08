import { NextResponse } from "next/server";
import { cleanEmail } from "@/lib/config";
import { DEV_RE, walletState } from "@/lib/wallet";
import { linkDevice } from "@/lib/viewer";

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}
export function creds(b: Record<string, unknown>) {
  const email = cleanEmail(b.email);
  const password = typeof b.password === "string" ? b.password : "";
  const device = String(b.device || "");
  return { email, password, device: DEV_RE.test(device) ? device : "" };
}
export async function linked(email: string, device: string, extra: Record<string, unknown> = {}) {
  const w = device ? await linkDevice(device, email) : null;
  return NextResponse.json({ ok: true, email, ...extra, ...(w ? await walletState(w) : {}) });
}
