import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

const pages = auth.middleware({ loginUrl: "/sign-in", publicRoutes: ["/sign-in", "/sign-up"] });

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!pathname.startsWith("/api/") || pathname.startsWith("/api/auth")) return pages(req);
  const { data } = await auth.getSession();
  return data?.user ? NextResponse.next() : Response.json({ error: "Unauthorized" }, { status: 401 });
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico).*)"] };
