"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, MAX_AGE, newToken, passwordOk } from "@/lib/session";

export async function signIn(_: { error: string } | null, f: FormData) {
  if (!process.env.ADMIN_PASSWORD) return { error: "ADMIN_PASSWORD is not set on the server" };
  if (!passwordOk(String(f.get("password")))) {
    await new Promise((r) => setTimeout(r, 1000)); // shortcut: a fixed delay slows guessing, no real rate limit
    return { error: "Wrong password" };
  }
  (await cookies()).set(COOKIE, newToken(), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: MAX_AGE });
  redirect("/");
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
  redirect("/sign-in");
}
