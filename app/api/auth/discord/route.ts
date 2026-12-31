import { NextResponse } from "next/server";
import { getDiscordAuthorizeUrl } from "@/lib/auth/discord-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  // UNO accounts are open to everyone, so that login never asks for the server list.
  if (searchParams.get("app") === "uno") {
    const state = Buffer.from(JSON.stringify({ app: "uno" })).toString("base64url");
    return NextResponse.redirect(getDiscordAuthorizeUrl(state, "identify"));
  }
  const returnTo = searchParams.get("returnTo") ?? "/shop";
  const state = Buffer.from(JSON.stringify({ returnTo })).toString("base64url");

  const url = getDiscordAuthorizeUrl(state);
  return NextResponse.redirect(url);
}
