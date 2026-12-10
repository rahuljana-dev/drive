"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";

type State = { error: string; email: string } | null;

export async function signIn(_: State, f: FormData): Promise<State> {
  const { error } = await auth.signIn.email({ email: String(f.get("email")), password: String(f.get("password")) });
  if (error) return { error: error.message || "Wrong email or password", email: String(f.get("email")) };
  redirect("/");
}

export async function signUp(_: State, f: FormData): Promise<State> {
  const { error } = await auth.signUp.email({
    name: String(f.get("name")), email: String(f.get("email")), password: String(f.get("password")),
  });
  if (error) return { error: error.message || "Could not create the account", email: String(f.get("email")) };
  redirect("/");
}
