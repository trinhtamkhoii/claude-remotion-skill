import { cookies } from "next/headers";
import { randomUUID } from "crypto";

const COOKIE = "af_vid";

/** Anonymous visitor id kept in a cookie, used only for counting and free-check limits. */
export async function getVisitorId(): Promise<string> {
  const jar = await cookies();
  let id = jar.get(COOKIE)?.value;
  if (!id) {
    id = randomUUID();
    jar.set(COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
    });
  }
  return id;
}

const FAMILY_COOKIE = "af_family";

/** Family link id saved on a parent's phone after they open the link their child sent. */
export async function getFamilyId(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(FAMILY_COOKIE)?.value ?? null;
}

export async function setFamilyId(id: string): Promise<void> {
  const jar = await cookies();
  jar.set(FAMILY_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365 * 2,
    path: "/",
  });
}
