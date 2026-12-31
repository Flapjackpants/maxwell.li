import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loadAccount, logIn, signUp } from "@/lib/uno/accounts";
import { networkOf } from "@/lib/uno/rooms";
import { createUnoToken, unoSessionCookie } from "@/lib/uno/session";
import { signedInId } from "../rooms/shared";

const MAX_TRIES_PER_MINUTE = 10;
const tries = new Map<string, { count: number; resetAt: number }>();

const bodySchema = z.object({
  mode: z.enum(["login", "signup"]),
  username: z.string().trim().regex(/^\w{3,16}$/),
  password: z.string().min(8).max(200),
});

function tooManyTries(network: string, now: number): boolean {
  for (const [key, entry] of tries) if (now >= entry.resetAt) tries.delete(key);
  const entry = tries.get(network) ?? { count: 0, resetAt: now + 60_000 };
  entry.count += 1;
  tries.set(network, entry);
  return entry.count > MAX_TRIES_PER_MINUTE;
}

export async function GET(request: NextRequest) {
  return NextResponse.json({ account: await loadAccount(await signedInId(request)) });
}

export async function POST(request: NextRequest) {
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json(
      { error: "Names use 3 to 16 letters, numbers or _. Passwords need at least 8 characters." },
      { status: 400 },
    );
  }
  if (tooManyTries(networkOf(request.headers.get("x-real-ip")), Date.now())) {
    return NextResponse.json({ error: "Too many tries. Wait a minute, then try again." }, { status: 429 });
  }
  const { mode, username, password } = body.data;
  const account = await (mode === "signup" ? signUp(username, password) : logIn(username, password));
  if (!account) {
    return mode === "signup"
      ? NextResponse.json({ error: "That name is taken." }, { status: 409 })
      : NextResponse.json({ error: "Wrong name or password." }, { status: 401 });
  }
  const response = NextResponse.json({ account });
  response.cookies.set(unoSessionCookie(await createUnoToken(account.id)));
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ account: null });
  response.cookies.set(unoSessionCookie(""));
  return response;
}
