import { auth } from "@/lib/auth/server";

// The signed-in user's id; every file and folder belongs to exactly one owner. null = not signed in.
export async function owner() {
  const { data } = await auth.getSession();
  return data?.user?.id ?? null;
}
export const unauthorized = () => Response.json({ error: "Unauthorized" }, { status: 401 });
