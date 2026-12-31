import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createRoom, listRooms, networkOf } from "@/lib/uno/rooms";
import { flushRatings, playerToken, roomResponse, signedInId, signedInMember } from "./shared";
import { lobbySize } from "./schemas";

const createSchema = z.object({
  name: z.string().trim().max(16),
  visibility: z.enum(["public", "network", "private"]),
  maxPlayers: lobbySize.nullable(),
});

export async function GET(request: NextRequest) {
  const network = networkOf(request.headers.get("x-real-ip"));
  const rooms = listRooms(network, (await signedInId(request)) !== null);
  void flushRatings();
  return NextResponse.json({ network, ...rooms });
}

export async function POST(request: NextRequest) {
  const body = createSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Names can have up to 16 characters." }, { status: 400 });
  }
  const token = playerToken(request) ?? crypto.randomUUID();
  const network = networkOf(request.headers.get("x-real-ip"));
  const member = await signedInMember(request);
  return roomResponse(() => createRoom({ ...body.data, network, token, member }), token);
}
