import { randomBytes } from "crypto";
import { getStore, today } from "./store";

/**
 * Family links: an adult child with a plan sets AskFirst up on a parent's phone.
 * - The parent opens /f/<id> once; their phone is then covered by the child's plan, no login needed.
 * - The child sees on /account when the parent checked something and the verdict. Never what was checked.
 */

export interface Family {
  id: string;
  ownerEmail: string;
  parentName: string; // what the child calls them, e.g. "Mum"
  date: string;
}

export interface FamilyEvent {
  at: number; // ms timestamp
  verdict: string;
}

const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;

export async function createFamily(ownerEmail: string, parentName: string): Promise<Family> {
  const store = getStore();
  const fam: Family = { id: randomBytes(9).toString("base64url"), ownerEmail, parentName, date: today() };
  await store.hset("families", fam.id, { ...fam });
  await store.sadd(`families:owner:${ownerEmail}`, fam.id);
  await store.incr("families:total");
  return fam;
}

export async function getFamily(id: unknown): Promise<Family | null> {
  if (typeof id !== "string" || !ID_RE.test(id)) return null;
  const f = (await getStore().hgetall("families"))[id];
  return f ? (f as unknown as Family) : null;
}

export async function familiesOf(ownerEmail: string): Promise<Family[]> {
  const ids = await getStore().smembers(`families:owner:${ownerEmail}`);
  const all = await getStore().hgetall("families");
  return ids.map((id) => all[id] as unknown as Family | undefined).filter((f): f is Family => Boolean(f));
}

export async function recordFamilyCheck(id: string, verdict: string): Promise<void> {
  const at = Date.now();
  await getStore().hset(`family:${id}:events`, String(at), { at, verdict });
  await getStore().incr("checks:family");
}

export async function familyEvents(id: string): Promise<FamilyEvent[]> {
  const raw = await getStore().hgetall(`family:${id}:events`);
  return Object.values(raw)
    .map((e) => ({ at: Number(e.at), verdict: String(e.verdict) }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 20);
}
