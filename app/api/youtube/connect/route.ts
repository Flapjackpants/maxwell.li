import { NextResponse } from "next/server";
import { appUrl } from "@/lib/app-url";
import { getAdminSession } from "@/lib/auth/require-user";
import { getGoogleAuthorizeUrl, signGoogleState } from "@/lib/google/oauth";

export const dynamic = "force-dynamic";

/** Sends the admin to Google to (re)connect the account behind the live /youtube stats. */
export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.redirect(appUrl("/api/auth/discord?returnTo=/youtube"));
  }
  return NextResponse.redirect(
    getGoogleAuthorizeUrl(await signGoogleState(session.userId)),
  );
}
