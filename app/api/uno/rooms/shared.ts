import { NextRequest, NextResponse } from "next/server";
import { RoomError, type RoomView } from "@/lib/uno/rooms";

const PLAYER_COOKIE = "uno_player";

export function playerToken(request: NextRequest): string | undefined {
  return request.cookies.get(PLAYER_COOKIE)?.value;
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
  }
}
