import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { joinQueue } from "@/lib/uno/rooms";
import { lobbySize } from "../rooms/schemas";
import { playerToken, roomResponse, signedInMember } from "../rooms/shared";

const queueSchema = z.object({ size: lobbySize, ruleset: z.enum(["tournament", "party"]) });

export async function POST(request: NextRequest) {
  const body = queueSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Pick a lobby size and rules." }, { status: 400 });
  const member = await signedInMember(request);
  if (!member) return NextResponse.json({ error: "Sign in to use the queue." }, { status: 401 });
  const token = playerToken(request) ?? crypto.randomUUID();
  return roomResponse(() => joinQueue({ ...body.data, token, member }), token);
}
