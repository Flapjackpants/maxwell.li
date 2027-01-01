import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  CARDS,
  COLORS,
  decksFor,
  DEFAULT_RULES,
  MAX_HAND_SIZE,
  MAX_PLAYERS,
  MIN_HAND_SIZE,
  type Rules,
} from "@/lib/uno/engine";
import { MOVE_LIMIT } from "@/lib/uno/minigames";
import { MAX_CHAT_LENGTH } from "@/lib/uno/limits";
import { actInRoom, getRoom, networkOf, waitForNews } from "@/lib/uno/rooms";
import { lobbySize } from "../schemas";
import { playerToken, roomResponse, signedInMember } from "../shared";

const seat = z.number().int().min(0).max(MAX_PLAYERS - 1);

const card = z.number().int().min(0).max(CARDS.length * decksFor(MAX_PLAYERS, MAX_HAND_SIZE) - 1);

const rules = z.object({
  ...Object.fromEntries(Object.keys(DEFAULT_RULES).map((key) => [key, z.boolean()])),
  handSize: z.number().int().min(MIN_HAND_SIZE).max(MAX_HAND_SIZE),
}) as unknown as z.ZodType<Rules>;

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("join"), name: z.string().trim().max(16) }),
  z.object({
    type: z.literal("rules"),
    rules,
  }),
  z.object({
    type: z.literal("settings"),
    maxPlayers: lobbySize.nullable(),
    turnTimer: z.boolean(),
    rated: z.boolean(),
  }),
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("skip") }),
  z.object({ type: z.literal("chat"), text: z.string().trim().min(1).max(MAX_CHAT_LENGTH) }),
  z.object({ type: z.literal("vote"), yes: z.boolean() }),
  z.object({ type: z.literal("kick"), seat }),
  z.object({ type: z.literal("leave") }),
  z.object({
    type: z.literal("play"),
    card,
    then: z.array(card).max(100).optional(),
    color: z.enum(COLORS).optional(),
    target: seat.optional(),
  }),
  z.object({ type: z.literal("roulette"), color: z.enum(COLORS) }),
  z.object({ type: z.literal("draw") }),
  z.object({ type: z.literal("pass") }),
  z.object({ type: z.literal("move"), cell: z.number().int().min(0).max(MOVE_LIMIT - 1) }),
  z.object({ type: z.literal("ready"), double: z.boolean() }),
  z.object({ type: z.literal("bet"), on: seat.nullable(), count: z.number().int().min(0) }),
  z.object({ type: z.literal("uno") }),
  z.object({ type: z.literal("catch") }),
]);

type Context = { params: Promise<{ code: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  const { code } = await params;
  const network = networkOf(request.headers.get("x-real-ip"));
  const token = playerToken(request);
  const since = request.nextUrl.searchParams.get("since");
  if (since !== null) await waitForNews(code, token, Number(since));
  return roomResponse(() => getRoom(code, network, token));
}

export async function POST(request: NextRequest, { params }: Context) {
  const { code } = await params;
  const body = actionSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "That move is not valid." }, { status: 400 });
  }
  const token = playerToken(request) ?? crypto.randomUUID();
  const network = networkOf(request.headers.get("x-real-ip"));
  const member = body.data.type === "join" ? await signedInMember(request) : null;
  return roomResponse(() => actInRoom(code, network, token, body.data, Date.now(), member), token);
}
