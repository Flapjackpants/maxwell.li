import { NextResponse } from "next/server";
import { appUrl } from "@/lib/app-url";
import { getAdminSession } from "@/lib/auth/require-user";
import { exchangeGoogleCode, verifyGoogleState } from "@/lib/google/oauth";
import { saveGoogleToken } from "@/lib/google/tokens";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.redirect(appUrl("/shop?error=admin_required"));
  }

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  if (!code || !state || !(await verifyGoogleState(state, session.userId))) {
    return NextResponse.redirect(appUrl("/youtube?google=failed"));
  }

  try {
    await saveGoogleToken(session.userId, await exchangeGoogleCode(code));
  } catch (err) {
    console.error("[youtube] connecting Google failed:", err);
    return NextResponse.redirect(appUrl("/youtube?google=failed"));
  }
  return NextResponse.redirect(appUrl("/youtube?google=connected"));
}
