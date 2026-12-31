import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createRoom, listRooms, networkOf } from "@/lib/uno/rooms";
import { playerToken, roomResponse } from "./shared";

const createSchema = z.object({
  name: z.string().trim().max(16),
  isPrivate: z.boolean(),
});

export async function GET(request: NextRequest) {
  const network = networkOf(request.headers.get("x-real-ip"));
  return NextResponse.json({ network, rooms: listRooms(network) });
}

export async function POST(request: NextRequest) {
  const body = createSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Names can have up to 16 characters." }, { status: 400 });
  }
  const token = playerToken(request) ?? crypto.randomUUID();
  const network = networkOf(request.headers.get("x-real-ip"));
  return roomResponse(() => createRoom({ ...body.data, network, token }), token);
}
