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
  parentEmail?: string; // lets the parent forward suspicious emails to check@ for a reply
  safeWord?: string; // family code word against "grandchild in trouble" and voice-clone calls
  lang?: string; // the parent's phone language, so emailed answers come in their language
}

export interface FamilyEvent {
  at: number; // ms timestamp
  verdict: string; // a check verdict (scam, suspicious, likely_safe, not_sure) or an event kind (shield_blocked, shield_popup, help, pause, email_check)
  detail?: string; // a website name for Shield events; never message content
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
  await recordFamilyEvent(id, verdict);
  await getStore().incr("checks:family");
}

export async function recordFamilyEvent(id: string, kind: string, detail = ""): Promise<void> {
  const at = Date.now() + Math.random(); // unique field even for two events in the same millisecond
  await getStore().hset(`family:${id}:events`, String(at), { at, verdict: kind, detail });
}

export async function familyEvents(id: string, limit = 20): Promise<FamilyEvent[]> {
  const raw = await getStore().hgetall(`family:${id}:events`);
  return Object.values(raw)
    .map((e) => ({ at: Math.floor(Number(e.at)), verdict: String(e.verdict), detail: e.detail ? String(e.detail) : undefined }))
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

export async function updateFamily(fam: Family, changes: Partial<Pick<Family, "parentEmail" | "safeWord" | "parentName" | "lang">>): Promise<Family> {
  const next = { ...fam, ...changes };
  await getStore().hset("families", fam.id, { ...next });
  if (changes.parentEmail !== undefined && changes.parentEmail !== fam.parentEmail) {
    if (fam.parentEmail) await getStore().hset("families:byParentEmail", fam.parentEmail, { id: "" });
    if (changes.parentEmail) await getStore().hset("families:byParentEmail", changes.parentEmail, { id: fam.id });
  }
  return next;
}

export async function familyByParentEmail(email: string): Promise<Family | null> {
  const ref = (await getStore().hgetall("families:byParentEmail"))[email];
  return ref?.id ? getFamily(String(ref.id)) : null;
}

/** Everyone with a family link, for the daily/weekly jobs. */
export async function allFamilies(): Promise<Family[]> {
  return Object.values(await getStore().hgetall("families")) as unknown as Family[];
}
