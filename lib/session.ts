import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const COOKIE = "drive_session";
export const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

// The session is "<expiry>.<HMAC of expiry keyed by ADMIN_PASSWORD>", so changing the password signs everyone out.
const mac = (exp: string) => createHmac("sha256", process.env.ADMIN_PASSWORD ?? "").update(exp).digest("hex");
const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export const passwordOk = (given: string) => !!process.env.ADMIN_PASSWORD && same(given, process.env.ADMIN_PASSWORD);

export function newToken() {
  const exp = String(Date.now() + MAX_AGE * 1000);
  return `${exp}.${mac(exp)}`;
}

export function tokenOk(token?: string) {
  if (!process.env.ADMIN_PASSWORD || !token) return false;
  const [exp, sig = ""] = token.split(".");
  return Number(exp) > Date.now() && same(sig, mac(exp));
}
