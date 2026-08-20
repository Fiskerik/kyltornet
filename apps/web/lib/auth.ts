import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";

type CookieReader = { get(name: string): { value: string } | undefined };
type CookieWriter = { set(...args: any[]): void };

const COOKIE = "kyltorn_session";

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET måste vara minst 32 tecken");
  return new TextEncoder().encode(value);
}

export async function verifyPassword(password: string) {
  const hash = process.env.ADMIN_PASSWORD_HASH;
  if (!hash) return false;
  return bcrypt.compare(password, hash);
}

export async function createSession(responseCookies: CookieWriter) {
  const token = await new SignJWT({ role: "admin" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("12h").sign(secret());
  responseCookies.set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
}

export async function hasSession(requestCookies: CookieReader) {
  const token = requestCookies.get(COOKIE)?.value;
  if (!token) return false;
  try {
    const result = await jwtVerify(token, secret());
    return result.payload.role === "admin";
  } catch {
    return false;
  }
}

export function clearSession(responseCookies: CookieWriter) {
  responseCookies.set(COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}
