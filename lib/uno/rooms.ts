import { randomInt } from "node:crypto";
import { isIPv6 } from "node:net";
import {
  applyAction,
  COLORS,
  DEFAULT_RULES,
  MAX_PLAYERS,
  newGame,
  removePlayer,
  viewFor,
  type Action,
  type Game,
  type Rules,
  type View,
} from "./engine.ts";

const AWAY_MS = 30_000;
const LOBBY_DROP_MS = 120_000;
const ROOM_IDLE_MS = 30 * 60_000;
const REMATCH_MS = 30_000;
const MAX_ROOMS = 500;
const MAX_ROOMS_PER_NETWORK = 20;
const MAX_BAD_CODES_PER_MINUTE = 30;
/** No vowels, so codes never spell words. */
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";

const NAME_STARTS = ["Lucky", "Turbo", "Sneaky", "Cosmic", "Jolly", "Mighty", "Sleepy", "Zippy", "Fuzzy", "Brave"];
const NAME_ENDS = ["Otter", "Panda", "Gecko", "Moose", "Falcon", "Badger", "Yak", "Lynx", "Koala", "Newt"];

type Player = {
  /** Secret cookie value. Never send it to anyone. */
  token: string;
  name: string;
  lastSeen: number;
  wins: number;
  left: boolean;
  vote: boolean | null;
};

type Stage = "lobby" | "playing" | "voting" | "closed";

type Room = {
  code: string;
  network: string;
  isPrivate: boolean;
  rules: Rules;
  stage: Stage;
  players: Player[];
  game: Game | null;
  voteEnds: number;
  lastSeen: number;
};

export type RoomAction =
  | Action
  | { type: "join"; name: string }
  | { type: "rules"; rules: Rules }
  | { type: "start" }
  | { type: "vote"; yes: boolean }
  | { type: "kick"; seat: number }
  | { type: "leave" };

export type OpenRoom = { code: string; host: string; players: number };

export type RoomView =
  | { joined: false; code: string; host: string; players: number; canJoin: boolean }
  | {
      joined: true;
      code: string;
          isPrivate: boolean;
      rules: Rules;
      stage: Stage;
      seat: number;
      hostSeat: number;
      players: { name: string; wins: number; away: boolean; left: boolean; vote: boolean | null }[];
      voteSecondsLeft: number;
      game: View | null;
    };

export class RoomError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Store = {
  rooms: Map<string, Room>;
  badCodes: Map<string, { count: number; resetAt: number }>;
};

// shortcut: rooms live in one process and end on restart, move to shared storage before running replicas.
const shared = globalThis as typeof globalThis & { unoStore?: Store };
const store: Store = (shared.unoStore ??= { rooms: new Map(), badCodes: new Map() });

/** Groups visitors by public IP. IPv6 devices on one network share a /64. */
export function networkOf(ip: string | null): string {
  const address = ip?.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  if (!address) return "local";
  if (!isIPv6(address)) return address;
  const [head, tail] = address.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : 8 - start.length - end.length;
  const groups = [...start, ...Array<string>(Math.max(0, zeros)).fill("0"), ...end];
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":")}::/64`;
}

function pick<T>(items: ArrayLike<T>): T {
  return items[randomInt(items.length)];
}

function uniqueName(requested: string, players: Player[]): string {
  const base = requested.trim() || `${pick(NAME_STARTS)} ${pick(NAME_ENDS)}`;
  const taken = new Set(players.map((player) => player.name.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base} ${n}`;
  return name;
}

function newPlayer(token: string, name: string, players: Player[], now: number): Player {
  return { token, name: uniqueName(name, players), lastSeen: now, wins: 0, left: false, vote: null };
}

function isAway(player: Player, now: number): boolean {
  return now - player.lastSeen > AWAY_MS;
}

/** The first player who is here. An away host gets the role back when they return. */
function hostSeat(room: Room, now: number): number {
  const present = room.players.findIndex((player) => !player.left && !isAway(player, now));
  return present !== -1 ? present : room.players.findIndex((player) => !player.left);
}

function startGame(room: Room) {
  room.game = newGame(room.players.length, room.rules);
  room.stage = "playing";
  for (const player of room.players) player.vote = null;
}

/** The least a player can do with their turn. */
function playForAbsent(game: Game) {
  if (game.roulette === "choose") applyAction(game, game.turn, { type: "roulette", color: pick(COLORS) });
  else applyAction(game, game.turn, { type: game.drawn === null ? "draw" : "pass" });
}

/** Moves the room on after an action or as time passes. Rooms have no timers of their own. */
function settle(room: Room, now: number) {
  if (room.stage === "lobby") {
    room.players = room.players.filter((player) => now - player.lastSeen <= LOBBY_DROP_MS);
  }

  const game = room.game;
  if (room.stage === "playing" && game) {
    const someoneHere = room.players.some((player) => !player.left && !isAway(player, now));
    if (game.winner === null && someoneHere && isAway(room.players[game.turn], now)) {
      playForAbsent(game);
    }
    if (game.winner !== null) {
      room.players[game.winner].wins += 1;
      room.stage = "voting";
      room.voteEnds = now + REMATCH_MS;
    }
  }

  if (room.stage === "voting") {
    const here = room.players.filter((player) => !player.left);
    const yes = here.filter((player) => player.vote === true);
    const undecided = here.filter((player) => player.vote === null).length;
    const timeUp = now >= room.voteEnds;
    if (yes.length >= 2 && (timeUp || undecided === 0)) {
      room.players = yes;
      startGame(room);
    } else if (timeUp || yes.length + undecided < 2) {
      room.stage = "closed";
    }
  }
}

function sweep(now: number) {
  for (const [code, room] of store.rooms) {
    settle(room, now);
    const empty = room.players.every((player) => player.left);
    if (empty || now - room.lastSeen > ROOM_IDLE_MS) store.rooms.delete(code);
  }
  for (const [network, bad] of store.badCodes) {
    if (now >= bad.resetAt) store.badCodes.delete(network);
  }
}

function seatOf(room: Room, token: string | undefined): number {
  return token ? room.players.findIndex((player) => player.token === token && !player.left) : -1;
}

/** Finds a room by code, marks the caller as present, and slows down anyone guessing codes. */
function findRoom(code: string, network: string, token: string | undefined, now: number): Room {
  const room = store.rooms.get(code.toUpperCase());
  const member = room?.players[seatOf(room, token)];
  const bad = store.badCodes.get(network);
  const counting = bad !== undefined && now < bad.resetAt;
  if (!member && counting && bad.count >= MAX_BAD_CODES_PER_MINUTE) {
    throw new RoomError(429, "Too many wrong codes. Wait a minute, then try again.");
  }
  if (room) {
    // Before settling, so a player who just came back is not treated as away.
    if (member) member.lastSeen = room.lastSeen = now;
    settle(room, now);
    if (room.players.some((player) => !player.left)) return room;
    store.rooms.delete(room.code);
  }
  if (counting) bad.count += 1;
  else store.badCodes.set(network, { count: 1, resetAt: now + 60_000 });
  throw new RoomError(404, "No game has that code. It may have ended.");
}

function viewRoom(room: Room, token: string | undefined, now: number): RoomView {
  const seat = seatOf(room, token);
  const host = hostSeat(room, now);
  if (seat === -1) {
    return {
      joined: false,
      code: room.code,
      host: room.players[host]?.name ?? "",
      players: room.players.filter((player) => !player.left).length,
      canJoin: room.stage === "lobby" && room.players.length < MAX_PLAYERS,
    };
  }
  return {
    joined: true,
    code: room.code,
    isPrivate: room.isPrivate,
    rules: room.rules,
    stage: room.stage,
    seat,
    hostSeat: host,
    players: room.players.map((player) => ({
      name: player.name,
      wins: player.wins,
      away: isAway(player, now),
      left: player.left,
      vote: player.vote,
    })),
    voteSecondsLeft:
      room.stage === "voting" ? Math.max(0, Math.ceil((room.voteEnds - now) / 1000)) : 0,
    game: room.game && viewFor(room.game, seat),
  };
}

export function listRooms(network: string, now = Date.now()): OpenRoom[] {
  sweep(now);
  return [...store.rooms.values()]
    .filter(
      (room) =>
        room.network === network &&
        !room.isPrivate &&
        room.stage === "lobby" &&
        room.players.length < MAX_PLAYERS,
    )
    .map((room) => ({
      code: room.code,
      host: room.players[hostSeat(room, now)].name,
      players: room.players.length,
    }));
}

export function createRoom(
  { name, isPrivate, network, token }: { name: string; isPrivate: boolean; network: string; token: string },
  now = Date.now(),
): RoomView {
  sweep(now);
  const fromNetwork = [...store.rooms.values()].filter((room) => room.network === network);
  if (store.rooms.size >= MAX_ROOMS || fromNetwork.length >= MAX_ROOMS_PER_NETWORK) {
    throw new RoomError(503, "Too many games are open right now. Try again later.");
  }
  let code: string;
  do {
    code = Array.from({ length: 4 }, () => pick(CODE_LETTERS)).join("");
  } while (store.rooms.has(code));

  const room: Room = {
    code,
    network,
    isPrivate,
    rules: { ...DEFAULT_RULES },
    stage: "lobby",
    players: [newPlayer(token, name, [], now)],
    game: null,
    voteEnds: 0,
    lastSeen: now,
  };
  store.rooms.set(code, room);
  return viewRoom(room, token, now);
}

export function getRoom(
  code: string,
  network: string,
  token: string | undefined,
  now = Date.now(),
): RoomView {
  return viewRoom(findRoom(code, network, token, now), token, now);
}

function dropPlayer(room: Room, seat: number) {
  if (room.stage === "lobby") {
    room.players.splice(seat, 1);
    return;
  }
  room.players[seat].left = true;
  if (room.stage === "playing" && room.game) removePlayer(room.game, seat);
}

export function actInRoom(
  code: string,
  network: string,
  token: string,
  action: RoomAction,
  now = Date.now(),
): RoomView {
  const room = findRoom(code, network, token, now);
  const seat = seatOf(room, token);

  if (action.type === "join") {
    if (seat !== -1) return viewRoom(room, token, now);
    if (room.stage !== "lobby") throw new RoomError(409, "This game has already started.");
    if (room.players.length >= MAX_PLAYERS) throw new RoomError(409, "This game is full.");
    room.players.push(newPlayer(token, action.name, room.players, now));
    room.lastSeen = now;
    return viewRoom(room, token, now);
  }

  if (seat === -1) throw new RoomError(403, "You are not in this game.");

  const requireHost = () => {
    if (hostSeat(room, now) !== seat) throw new RoomError(403, "Only the host can do that.");
  };
  const requireLobby = () => {
    if (room.stage !== "lobby") throw new RoomError(409, "This game has already started.");
  };

  switch (action.type) {
    case "rules":
      requireHost();
      requireLobby();
      room.rules = action.rules;
      break;
    case "start":
      requireHost();
      requireLobby();
      if (room.players.length < 2) throw new RoomError(409, "You need at least two players.");
      startGame(room);
      break;
    case "vote":
      if (room.stage !== "voting") throw new RoomError(409, "The rematch vote is over.");
      room.players[seat].vote = action.yes;
      break;
    case "kick":
      requireHost();
      if (action.seat === seat || !room.players[action.seat] || room.players[action.seat].left) {
        throw new RoomError(400, "That player cannot be removed.");
      }
      dropPlayer(room, action.seat);
      break;
    case "leave":
      dropPlayer(room, seat);
      break;
    default: {
      if (room.stage !== "playing" || !room.game) throw new RoomError(409, "No game is running.");
      const problem = applyAction(room.game, seat, action);
      if (problem) throw new RoomError(409, problem);
    }
  }
  settle(room, now);
  if (room.players.every((player) => player.left)) store.rooms.delete(room.code);
  return viewRoom(room, token, now);
}
