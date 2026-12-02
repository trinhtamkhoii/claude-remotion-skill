import { cookies } from "next/headers";
import { randomUUID } from "crypto";

const COOKIE = "sp_vid";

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
