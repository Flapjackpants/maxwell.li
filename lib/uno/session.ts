import { jwtVerify, SignJWT } from "jose";

export const UNO_SESSION_COOKIE = "uno_session";
const MAX_AGE = 60 * 60 * 24 * 30;
/** Keeps this session and the shop's apart, although both are signed with one secret. */
const AUDIENCE = "uno";

function secret() {
  const value = process.env.SESSION_SECRET?.trim();
  if (!value) throw new Error("SESSION_SECRET is not set");
  return new TextEncoder().encode(value);
}

export function createUnoToken(accountId: number): Promise<string> {
  return new SignJWT({ accountId })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
}

export async function verifyUnoToken(token: string | undefined): Promise<number | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { audience: AUDIENCE });
    return typeof payload.accountId === "number" ? payload.accountId : null;
  } catch {
    return null;
  }
}

/** Pass an empty token to sign out. */
export function unoSessionCookie(token: string) {
  return {
    name: UNO_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/api/uno",
    maxAge: token ? MAX_AGE : 0,
  };
}
