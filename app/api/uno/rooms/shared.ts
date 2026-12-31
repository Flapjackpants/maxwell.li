import { NextRequest, NextResponse } from "next/server";
import { loadAccount, saveRatings } from "@/lib/uno/accounts";
import { returnRatings, RoomError, takeRatings, type RoomView } from "@/lib/uno/rooms";
import { UNO_SESSION_COOKIE, verifyUnoToken } from "@/lib/uno/session";

const PLAYER_COOKIE = "uno_player";

export function playerToken(request: NextRequest): string | undefined {
  return request.cookies.get(PLAYER_COOKIE)?.value;
}

/** The signed-in account's id. Reads only the cookie, so polling can use it. */
export function signedInId(request: NextRequest): Promise<number | null> {
  return verifyUnoToken(request.cookies.get(UNO_SESSION_COOKIE)?.value);
}

export async function signedInMember(request: NextRequest) {
  return loadAccount(await signedInId(request));
}

/** Stores the results of rounds that ended. Whatever fails waits for the next request. */
export async function flushRatings() {
  const changes = takeRatings();
  try {
    await saveRatings(changes);
  } catch (error) {
    returnRatings(changes);
    console.error("Could not save UNO ratings:", error);
  }
}

/** Runs a room call and turns rule violations into JSON errors. Pass a token to store it. */
export function roomResponse(run: () => RoomView, token?: string): NextResponse {
  try {
    const response = NextResponse.json(run());
    if (token) {
      response.cookies.set({
        name: PLAYER_COOKIE,
        value: token,
        maxAge: 31536000,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/api/uno",
      });
    }
    return response;
  } catch (error) {
    if (error instanceof RoomError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  } finally {
    // Players should not wait for the database.
    void flushRatings();
  }
}
