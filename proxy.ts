import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, tokenOk } from "@/lib/session";

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/sign-in" || tokenOk(req.cookies.get(COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.redirect(new URL("/sign-in", req.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico).*)"] };
