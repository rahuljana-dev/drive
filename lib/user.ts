import { cookies } from "next/headers";
import { COOKIE, tokenOk } from "@/lib/session";

// Single-user app: every file belongs to "admin". null = not signed in.
export const ADMIN = "admin";
export async function owner() {
  return tokenOk((await cookies()).get(COOKIE)?.value) ? ADMIN : null;
}
export const unauthorized = () => Response.json({ error: "Unauthorized" }, { status: 401 });
