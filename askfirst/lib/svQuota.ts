/**
 * The old instant videos are retired: videos are ordered on /api/orders. The old files that import these names are
 * still on the branch (files there are never deleted), so the names stay and nothing here can start a paid call.
 */
import { Fail } from "@/lib/sv";

export async function reserve(_req: Request, _uid: string, _vid: string, _domain: string, _ai: boolean): Promise<void> {
  throw new Fail(410, "retired", "This has moved. Order your videos from your page.");
}
export async function release(_uid: string, _vid: string) {}
export async function commit(_vid: string) {}
export const scriptAllowed = async (_uid: string) => false;
export const siteScriptAllowed = async () => false;
export const guessAllowed = async (_uid: string) => false;
export async function mayFail(_req: Request, _uid: string) {
  return false;
}
export async function countFail(_req: Request, _uid: string) {}
