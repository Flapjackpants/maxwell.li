import { randomInt } from "node:crypto";
import { isIPv6 } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { botAction, introAction } from "./bot.ts";
import { CAT_MODE_OFF, nextCatMode, type CatState } from "./cat-mode.ts";
import { clampChange, pairPoints } from "./elo.ts";
import {
  applyAction,
  COLORS,
  DEFAULT_RULES,
  endIntro,
  MAX_PLAYERS,
  newGame,
  owesAnswer,
  removePlayer,
  turnActions,
  viewFor,
  type Action,
  type Game,
  type Rules,
  type Toggle,
  type View,
} from "./engine.ts";
import { CLOCK_MS, DEAL_MS, INTRO_MS, MOVE_MS } from "./limits.ts";
import { GAME_CARDS } from "./minigames.ts";

const AWAY_MS = 30_000;
/** Browsers wake a hidden tab only once a minute, so waiting players get longer than that. */
const LOBBY_DROP_MS = 120_000;
const QUEUE_DROP_MS = 75_000;
/** A player gone this long from a game with ELO has lost it. */
const FORFEIT_MS = 120_000;
const ROOM_IDLE_MS = 30 * 60_000;
const INTERMISSION_MS = 60_000;
const TURN_MS = 30_000;
const QUEUE_MS_PER_PAIR = 30_000;
const ABSENT_TURN_MS = 1000;
const BOT_DRAW_MS = 250;
const BOT_MOVE_MS = 700;
/** Leaves time to call UNO late before a bot catches it. */
const BOT_CATCH_MS = 2500;
const MAX_STEPS_PER_POLL = 10;
const MAX_ROOMS = 500;
const MAX_ROOMS_PER_NETWORK = 20;
const MAX_SPECTATORS = 50;
const MAX_BAD_CODES_PER_MINUTE = 30;
const CHAT_KEPT = 50;
const CHAT_BURST = 5;
const CHAT_BURST_MS = 10_000;
/** Longest wait of a request for news. Countdowns need an answer every second. */
const HOLD_MS = 1000;
const HOLD_STEP_MS = 50;
/** No vowels, so codes never spell words. */
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";

const NAME_STARTS = ["Lucky", "Turbo", "Sneaky", "Cosmic", "Jolly", "Mighty", "Sleepy", "Zippy", "Fuzzy", "Brave"];
const NAME_ENDS = ["Otter", "Panda", "Gecko", "Moose", "Falcon", "Badger", "Yak", "Lynx", "Koala", "Newt"];

export type LobbySize = 2 | 4 | 8 | 16 | 32;
export type Visibility = "public" | "network" | "private";
export type Ruleset = "tournament" | "party";

/** Every toggle changes to the same value, except those that have no place in a queue game. */
function allRules(on: boolean): Rules {
  const rules = Object.fromEntries(Object.keys(DEFAULT_RULES).map((key) => [key, on])) as Record<Toggle, boolean>;
  // Strangers should not have to wait while two players are in a minigame.
  for (const card of GAME_CARDS) rules[card] = false;
  return { ...rules, automatic: false, winnerStarts: false, handSize: DEFAULT_RULES.handSize };
}
const RULESETS: Record<Ruleset, Rules> = { tournament: allRules(false), party: allRules(true) };

/** The signed-in account behind a request. */
export type Member = { id: number; username: string; elo: number };

export type RatingChange = { accountId: number; change: number; won: boolean };

type Player = {
  /** Secret cookie value. Never send it to anyone. Bots have none. */
  token: string;
  name: string;
  /** The lowest number that nobody else in the room had. The client turns it into a color. */
  color: number;
  account: { id: number; elo: number } | null;
  /** The rating a bot plays at, or null for a person. */
  botElo: number | null;
  lastSeen: number;
  wins: number;
  left: boolean;
  kicked: boolean;
  vote: boolean | null;
  /** What the current round did to this player's rating, once that is settled. */
  eloChange: number | null;
};

type Message = { id: number; from: Player; text: string; at: number };

type Stage = "lobby" | "playing" | "voting" | "closed";

type Settings = {
  /** Null means no limit. */
  maxPlayers: LobbySize | null;
  turnTimer: boolean;
  /** Counts for ELO. Public and queue games always do. */
  rated: boolean;
};

type Room = Settings & {
  code: string;
  /** Goes up with every change, so clients can wait for news and drop stale answers. */
  version: number;
  network: string;
  visibility: Visibility;
  rules: Rules;
  /** For private rooms only. */
  cat: CatState;
  stage: Stage;
  players: Player[];
  /** They take free seats in this order when the next round starts. */
  spectators: Player[];
  /** The latest messages, oldest first. */
  chat: Message[];
  /** Set for matchmade games, which have no host, no code and no rematch. */
  queue: { ruleset: Ruleset; size: LobbySize; endsAt: number } | null;
  game: Game | null;
  lastWinner: Player | null;
  intermissionEnds: number;
  /** When the current turn last moved on, or will once the cards are dealt. Bots and the turn timer count from here. */
  movedAt: number;
  /** How much of the log `movedAt` already takes into account. */
  timedEvents: number;
  /** By side, the time left in the current minigame when the current move began. */
  clocks: number[];
  lastSeen: number;
};

export type RoomAction =
  | Action
  | { type: "join"; name: string }
  | { type: "rules"; rules: Rules }
  | ({ type: "settings" } & Settings)
  | { type: "start" }
  | { type: "vote"; yes: boolean }
  | { type: "skip" }
  | { type: "chat"; text: string }
  | { type: "kick"; seat: number }
  | { type: "leave" };

export type OpenRoom = {
  /** Null for a public game when the caller is not signed in. */
  code: string | null;
  host: string;
  players: number;
  maxPlayers: number | null;
  running: boolean;
};

export type RoomView =
  | {
      joined: false;
      version: number;
      code: string;
      host: string;
      players: number;
      entry: "play" | "watch" | "none";
      needsAccount: boolean;
    }
  | (Settings & {
      joined: true;
      version: number;
      code: string;
      visibility: Visibility;
      rules: Rules;
      catMode: boolean;
      stage: Stage;
      /** -1 for a spectator. */
      seat: number;
      /** -1 when nobody hosts. */
      hostSeat: number;
      players: {
        name: string;
        color: number;
        wins: number;
        away: boolean;
        left: boolean;
        vote: boolean | null;
        bot: boolean;
        elo: number | null;
        eloChange: number | null;
      }[];
      spectators: number;
      /** Ids go up, so a client can tell what is new. */
      chat: { id: number; name: string; color: number; mine: boolean; text: string }[];
      /** Who would play if the next round started now. */
      ready: number;
      queue: { ruleset: Ruleset; size: LobbySize } | null;
      /** Until the queue or the intermission ends. */
      secondsLeft: number;
      turnSecondsLeft: number | null;
      /** By side, what everyone in the running minigame has left. */
      clocks: number[] | null;
      game: View | null;
    });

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
  /** Finished results that are not in the database yet. */
  ratings: RatingChange[];
};

// shortcut: rooms live in one process and end on restart, move to shared storage before running replicas.
const shared = globalThis as typeof globalThis & { unoStore?: Store };
const store: Store = (shared.unoStore ??= { rooms: new Map(), badCodes: new Map(), ratings: [] });

/** Hands over every unsaved result. Put them back with `returnRatings` when saving fails. */
export function takeRatings(): RatingChange[] {
  return store.ratings.splice(0);
}

export function returnRatings(changes: RatingChange[]) {
  store.ratings.push(...changes);
}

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

function newPlayer(token: string, name: string, member: Member | null, players: Player[], now: number): Player {
  const colors = new Set(players.map((player) => player.color));
  let color = 0;
  while (colors.has(color)) color += 1;
  return {
    token,
    name: uniqueName(member?.username ?? name, players),
    color,
    account: member && { id: member.id, elo: member.elo },
    botElo: null,
    lastSeen: now,
    wins: 0,
    left: false,
    kicked: false,
    vote: null,
    eloChange: null,
  };
}

function isAway(player: Player, now: number): boolean {
  return player.botElo === null && now - player.lastSeen > AWAY_MS;
}

function isPerson(player: Player): boolean {
  return player.botElo === null && !player.left;
}

function capacity(room: Room): number {
  return room.maxPlayers ?? MAX_PLAYERS;
}

function isRated(room: Room): boolean {
  return room.rated || room.visibility === "public" || room.queue !== null;
}

/** The first player who is here. An away host gets the role back when they return. */
function hostSeat(room: Room, now: number): number {
  if (room.queue) return -1;
  const present = room.players.findIndex((player) => !player.left && !isAway(player, now));
  return present !== -1 ? present : room.players.findIndex((player) => !player.left);
}

function startGame(room: Room, now: number) {
  const winner = room.rules.winnerStarts && room.lastWinner ? room.players.indexOf(room.lastWinner) : -1;
  room.game = newGame(room.players.length, room.rules, Math.random, winner === -1 ? undefined : winner);
  room.stage = "playing";
  room.movedAt = now + DEAL_MS;
  room.timedEvents = room.game.log.length;
  for (const player of room.players) {
    player.vote = null;
    player.eloChange = null;
  }
}

// ─── ELO ─────────────────────────────────────────────────────────────────────

function ratingOf(player: Player) {
  if (player.botElo !== null) return { elo: player.botElo, bot: true };
  return player.account && { elo: player.account.elo, bot: false };
}

function rate(player: Player, points: number, won: boolean) {
  if (!player.account || player.eloChange !== null) return;
  const change = clampChange(player.account.elo, points);
  player.account.elo += change;
  player.eloChange = change;
  store.ratings.push({ accountId: player.account.id, change, won });
}

/** Settles the winner against every loser. Guests and kicked players do not count. */
function rateRound(room: Room, winner: Player) {
  const winnerRating = ratingOf(winner);
  if (!isRated(room) || !winnerRating) return;
  const losers = room.players.filter((player) => player !== winner && !player.kicked && ratingOf(player));
  if (losers.length === 0) return;
  const points = losers.map((loser) => pairPoints(winnerRating, ratingOf(loser)!, losers.length + 1));
  rate(winner, points.reduce((sum, value) => sum + value, 0), true);
  losers.forEach((loser, i) => rate(loser, -points[i], false));
}

/** A player who walks out loses at once to the average of everyone still playing. */
function rateForfeit(room: Room, player: Player) {
  const own = ratingOf(player);
  const others = room.players.flatMap((other) => (other === player || other.left ? [] : (ratingOf(other) ?? [])));
  if (!isRated(room) || !own || others.length === 0) return;
  const elo = others.reduce((sum, other) => sum + other.elo, 0) / others.length;
  const average = { elo, bot: others.every((other) => other.bot) };
  rate(player, -pairPoints(average, own, others.length + 1), false);
}

// ─── Time ────────────────────────────────────────────────────────────────────

/** Time for the current step before the room plays it, apart from bots and absent players. */
function stepMs({ turnTimer, clocks }: Room, { duel }: Game): number {
  if (duel) return duel.intro ? INTRO_MS : clocks[duel.board.mover];
  return turnTimer ? TURN_MS : Infinity;
}

/** Starts the clock of the next step, after the deal if hands were just shuffled. */
function restartClock(room: Room, at: number) {
  const { log, duel } = room.game!;
  const dealing = log.slice(room.timedEvents).some((event) => event.type === "shuffle");
  room.movedAt = at + (dealing ? DEAL_MS : 0);
  room.timedEvents = log.length;
  if (duel?.intro) room.clocks = duel.seats.map(() => CLOCK_MS);
}

/** Takes the time of a minigame move off the clock of whoever made it, and adds the time every move earns. */
function chargeMove(room: Room, side: number, spent: number) {
  room.clocks[side] += MOVE_MS - Math.max(0, spent);
}

/** Ends the turn of a player who is not playing it: pays what is owed, draws, and keeps the card. */
function playForAbsent(game: Game) {
  const seat = game.turn;
  if (game.duel) {
    applyAction(game, seat, pick(turnActions(viewFor(game, seat))));
    return;
  }
  do {
    if (game.roulette === "choose") applyAction(game, seat, { type: "roulette", color: pick(COLORS) });
    else applyAction(game, seat, { type: game.drawn === null ? "draw" : "pass" });
  } while (game.turn === seat && (game.paying || game.roulette || game.drawn !== null));
}

function playBot(game: Game, elo: number) {
  const seat = game.turn;
  if (applyAction(game, seat, botAction(viewFor(game, seat), elo))) playForAbsent(game);
  if (game.exposed === seat) applyAction(game, seat, { type: "uno" });
}

/** Bots answer at once, but a bot in the minigame first waits for the people it plays against. */
function answerForBots(room: Room, game: Game) {
  const owes = (seat: number) => game.duel !== null && owesAnswer(game.duel, seat, game.hands[seat].length);
  room.players.forEach((player, seat) => {
    if (player.botElo === null || !owes(seat)) return;
    const { seats } = game.duel!;
    if (seats.includes(seat) && seats.some((other) => room.players[other].botElo === null && owes(other))) return;
    applyAction(game, seat, introAction(viewFor(game, seat)));
  });
}

/** Plays every turn that is due without a person: bots, absent players and expired timers. */
function runTurns(room: Room, game: Game, now: number) {
  const bots = room.players.flatMap((player, seat) => (player.botElo === null ? [] : [seat]));
  const botTurnMs = Math.min(1000, Math.max(300, 8000 / Math.max(1, bots.length)));

  for (let i = 0; i < MAX_STEPS_PER_POLL && game.winner === null; i += 1) {
    const player = room.players[game.turn];
    const catching = bots.length > 0 && game.exposed !== null && room.players[game.exposed].botElo === null;
    const intro = game.duel?.intro === true;
    let wait = stepMs(room, game);
    if (intro) {
      answerForBots(room, game);
      if (!game.duel?.intro) {
        restartClock(room, now);
        continue;
      }
    } else if (player.botElo !== null) {
      wait = game.duel ? BOT_MOVE_MS : game.paying ? BOT_DRAW_MS : botTurnMs;
    } else if (isAway(player, now)) {
      wait = ABSENT_TURN_MS;
    }
    if (game.duel && !intro) wait = Math.min(wait, stepMs(room, game));
    if (catching) wait = BOT_CATCH_MS;
    const due = room.movedAt + wait;
    if (due > now) return;

    if (game.duel && !intro && !catching) chargeMove(room, game.duel.board.mover, wait);
    if (catching) applyAction(game, pick(bots), { type: "catch" });
    else if (intro) endIntro(game);
    else if (player.botElo !== null) playBot(game, player.botElo);
    else playForAbsent(game);
    // After a long pause, do not rush through everything that was missed.
    restartClock(room, Math.max(due, now - BOT_CATCH_MS));
  }
}

function fillWithBots(room: Room, size: number, now: number) {
  const elos = room.players.map((player) => player.account!.elo);
  const average = Math.round(elos.reduce((sum, elo) => sum + elo, 0) / elos.length);
  while (room.players.length < size) {
    room.players.push({ ...newPlayer("", "", null, room.players, now), botElo: average });
  }
}

/** Everyone who plays the next round if it starts now, in seat order. */
function stayers(room: Room, now: number): Player[] {
  const yes = room.players.filter((player) => !player.left && player.vote === true);
  const waiting = room.spectators.filter((player) => !isAway(player, now));
  return [...yes, ...waiting].slice(0, capacity(room));
}

function nextRound(room: Room, now: number) {
  const players = stayers(room, now);
  room.spectators = room.spectators.filter((player) => !players.includes(player));
  room.players = players;
  if (players.length >= 2) {
    startGame(room, now);
  } else {
    // One player is left. The room opens up again, so others can join them.
    room.stage = "lobby";
    room.game = null;
  }
}

/** Differs before and after every change that `settle` can make. */
function pulse({ stage, players, spectators, game }: Room): string {
  const duel = game?.duel;
  const answers = duel && [...duel.double, ...duel.bets].filter((answer) => answer !== null).length;
  return [stage, players.length, spectators.length, game?.log.length, game?.paid, duel?.board.moves, duel?.intro, answers].join();
}

/** Moves the room on after an action or as time passes. Rooms have no timers of their own. */
function settle(room: Room, now: number) {
  const before = pulse(room);
  runClock(room, now);
  if (pulse(room) !== before) room.version += 1;
}

function runClock(room: Room, now: number) {
  room.spectators = room.spectators.filter((player) => now - player.lastSeen <= LOBBY_DROP_MS);

  if (room.stage === "lobby") {
    const limit = room.queue ? QUEUE_DROP_MS : LOBBY_DROP_MS;
    room.players = room.players.filter((player) => now - player.lastSeen <= limit);
    if (room.queue && room.players.length > 0) {
      const { size, endsAt } = room.queue;
      if (room.players.length >= size || now >= endsAt) {
        fillWithBots(room, size, now);
        startGame(room, now);
      }
    }
  }

  const game = room.game;
  if (room.stage === "playing" && game) {
    if (isRated(room)) {
      room.players.forEach((player, seat) => {
        if (isPerson(player) && now - player.lastSeen > FORFEIT_MS) dropPlayer(room, seat);
      });
    }
    if (room.players.some((player) => isPerson(player) && !isAway(player, now))) runTurns(room, game, now);
    if (game.winner !== null) {
      const winner = room.players[game.winner];
      winner.wins += 1;
      room.lastWinner = winner;
      rateRound(room, winner);
      room.stage = room.queue ? "closed" : "voting";
      room.intermissionEnds = now + INTERMISSION_MS;
    }
  }

  if (room.stage === "voting") {
    const undecided = room.players.filter((player) => !player.left && player.vote === null).length;
    const ready = stayers(room, now).length;
    const timeUp = now >= room.intermissionEnds;
    if (ready === 0 && (timeUp || undecided === 0)) room.stage = "closed";
    else if (timeUp) nextRound(room, now);
  }
}

function isEmpty(room: Room): boolean {
  return room.spectators.length === 0 && !room.players.some(isPerson);
}

function sweep(now: number) {
  for (const [code, room] of store.rooms) {
    settle(room, now);
    if (isEmpty(room) || now - room.lastSeen > ROOM_IDLE_MS) store.rooms.delete(code);
  }
  for (const [network, bad] of store.badCodes) {
    if (now >= bad.resetAt) store.badCodes.delete(network);
  }
}

// ─── Requests ────────────────────────────────────────────────────────────────

function seatOf(room: Room, token: string | undefined): number {
  return token ? room.players.findIndex((player) => player.token === token && !player.left) : -1;
}

function memberOf(room: Room, token: string | undefined): Player | undefined {
  return (
    room.players[seatOf(room, token)] ??
    (token ? room.spectators.find((player) => player.token === token) : undefined)
  );
}

/** Finds a room by code, marks the caller as present, and slows down anyone guessing codes. */
function findRoom(code: string, network: string, token: string | undefined, now: number): Room {
  const room = store.rooms.get(code.toUpperCase());
  const member = room && memberOf(room, token);
  const bad = store.badCodes.get(network);
  const counting = bad !== undefined && now < bad.resetAt;
  if (!member && counting && bad.count >= MAX_BAD_CODES_PER_MINUTE) {
    throw new RoomError(429, "Too many wrong codes. Wait a minute, then try again.");
  }
  if (room) {
    // Before settling, so a player who just came back is not treated as away.
    if (member) member.lastSeen = room.lastSeen = now;
    settle(room, now);
    if (!isEmpty(room)) return room;
    store.rooms.delete(room.code);
  }
  if (counting) bad.count += 1;
  else store.badCodes.set(network, { count: 1, resetAt: now + 60_000 });
  throw new RoomError(404, "No game has that code. It may have ended.");
}

function entryFor(room: Room): "play" | "watch" | "none" {
  if (room.queue || room.stage === "closed") return "none";
  if (room.stage === "lobby") return room.players.length < capacity(room) ? "play" : "none";
  return room.spectators.length < MAX_SPECTATORS ? "watch" : "none";
}

function secondsUntil(time: number, now: number): number {
  return Math.max(0, Math.ceil((time - now) / 1000));
}

function viewRoom(room: Room, token: string | undefined, now: number): RoomView {
  const seat = seatOf(room, token);
  const host = hostSeat(room, now);
  const viewer = memberOf(room, token);
  if (!viewer) {
    return {
      joined: false,
      version: room.version,
      code: room.code,
      host: room.players[host]?.name ?? "",
      players: room.players.filter((player) => !player.left).length,
      entry: entryFor(room),
      needsAccount: room.rated,
    };
  }
  const { game, queue } = room;
  const running = room.stage === "playing" && game && (game.duel?.intro || room.players[game.turn].botElo === null);
  const stepEnds = running ? room.movedAt + stepMs(room, game) : Infinity;
  // While the cards are dealt, the clock stands still.
  const clockNow = Math.max(now, room.movedAt);
  const duel = room.stage === "playing" && !game?.duel?.intro ? game?.duel : null;
  return {
    joined: true,
    version: room.version,
    code: room.code,
    visibility: room.visibility,
    maxPlayers: room.maxPlayers,
    turnTimer: room.turnTimer,
    rated: isRated(room),
    rules: room.rules,
    catMode: room.cat.on,
    stage: room.stage,
    seat,
    hostSeat: host,
    players: room.players.map((player) => ({
      name: player.name,
      color: player.color,
      wins: player.wins,
      away: isAway(player, now),
      left: player.left,
      vote: player.vote,
      bot: player.botElo !== null,
      elo: ratingOf(player)?.elo ?? null,
      eloChange: player.eloChange,
    })),
    spectators: room.spectators.length,
    chat: room.chat.map(({ id, from, text }) => ({ id, name: from.name, color: from.color, mine: from === viewer, text })),
    ready: stayers(room, now).length,
    queue: queue && { ruleset: queue.ruleset, size: queue.size },
    secondsLeft: secondsUntil(queue ? queue.endsAt : room.intermissionEnds, now),
    turnSecondsLeft: stepEnds === Infinity ? null : secondsUntil(stepEnds, clockNow),
    clocks: duel
      ? room.clocks.map((left, side) => secondsUntil(left, side === duel.board.mover ? clockNow - room.movedAt : 0))
      : null,
    game: game && viewFor(game, seat),
  };
}

/** Public games anywhere, and open lobbies on the caller's network. */
export function listRooms(network: string, signedIn: boolean, now = Date.now()) {
  sweep(now);
  const describe = (room: Room, showCode: boolean): OpenRoom => ({
    code: showCode ? room.code : null,
    host: room.players[hostSeat(room, now)]?.name ?? "",
    players: room.players.filter((player) => !player.left).length,
    maxPlayers: room.maxPlayers,
    running: room.stage !== "lobby",
  });
  const open = [...store.rooms.values()].filter((room) => entryFor(room) !== "none");
  return {
    public: open.filter((room) => room.visibility === "public").map((room) => describe(room, signedIn)),
    nearby: open
      .filter((room) => room.visibility === "network" && room.network === network && room.stage === "lobby")
      .map((room) => describe(room, true)),
  };
}

function openRoom(
  room: Pick<Room, "network" | "visibility" | "maxPlayers" | "turnTimer" | "rules" | "queue" | "players">,
  now: number,
): Room {
  if (store.rooms.size >= MAX_ROOMS) {
    throw new RoomError(503, "Too many games are open right now. Try again later.");
  }
  let code: string;
  do {
    code = Array.from({ length: 4 }, () => pick(CODE_LETTERS)).join("");
  } while (store.rooms.has(code));
  const opened: Room = {
    ...room,
    code,
    version: 0,
    rated: false,
    cat: CAT_MODE_OFF,
    stage: "lobby",
    spectators: [],
    chat: [],
    game: null,
    lastWinner: null,
    intermissionEnds: 0,
    movedAt: now,
    timedEvents: 0,
    clocks: [],
    lastSeen: now,
  };
  store.rooms.set(code, opened);
  return opened;
}

export function createRoom(
  {
    name,
    visibility,
    maxPlayers = null,
    network,
    token,
    member = null,
  }: {
    name: string;
    visibility: Visibility;
    maxPlayers?: LobbySize | null;
    network: string;
    token: string;
    member?: Member | null;
  },
  now = Date.now(),
): RoomView {
  sweep(now);
  if (visibility === "public" && !member) throw new RoomError(403, "Sign in to host a public game.");
  const fromNetwork = [...store.rooms.values()].filter((room) => room.network === network);
  if (fromNetwork.length >= MAX_ROOMS_PER_NETWORK) {
    throw new RoomError(503, "Too many games are open right now. Try again later.");
  }
  const room = openRoom(
    {
      network,
      visibility,
      maxPlayers,
      turnTimer: visibility === "public",
      rules: { ...DEFAULT_RULES },
      queue: null,
      players: [newPlayer(token, name, member, [], now)],
    },
    now,
  );
  return viewRoom(room, token, now);
}

/** Puts a player in the first matching server that is still filling up, or opens a new one. */
export function joinQueue(
  { size, ruleset, token, member }: { size: LobbySize; ruleset: Ruleset; token: string; member: Member },
  now = Date.now(),
): RoomView {
  sweep(now);
  const waiting = [...store.rooms.values()].filter((room) => room.queue && room.stage === "lobby");
  for (const room of waiting) {
    room.players = room.players.filter((player) => player.account?.id !== member.id && player.token !== token);
    if (room.players.length === 0) store.rooms.delete(room.code);
  }
  let room = waiting.find(
    ({ queue, players }) => queue!.size === size && queue!.ruleset === ruleset && players.length > 0,
  );
  if (room) {
    room.players.push(newPlayer(token, "", member, room.players, now));
  } else {
    room = openRoom(
      {
        network: "queue",
        visibility: "private",
        maxPlayers: size,
        turnTimer: true,
        rules: { ...RULESETS[ruleset] },
        queue: { ruleset, size, endsAt: now + (size / 2) * QUEUE_MS_PER_PAIR },
        players: [newPlayer(token, "", member, [], now)],
      },
      now,
    );
  }
  room.lastSeen = now;
  room.version += 1;
  settle(room, now);
  return viewRoom(room, token, now);
}

/** Holds a request until the room is past this version, or until HOLD_MS is over. */
export async function waitForNews(code: string, token: string | undefined, since: number) {
  const room = store.rooms.get(code.toUpperCase());
  if (!room) return;
  const member = memberOf(room, token);
  // Before settling, so a player who just came back is not treated as away.
  if (member) member.lastSeen = room.lastSeen = Date.now();
  const end = Date.now() + HOLD_MS;
  while (room.version === since && Date.now() < end) {
    await sleep(HOLD_STEP_MS);
    settle(room, Date.now());
  }
}

export function getRoom(
  code: string,
  network: string,
  token: string | undefined,
  now = Date.now(),
): RoomView {
  return viewRoom(findRoom(code, network, token, now), token, now);
}

function dropPlayer(room: Room, seat: number, kicked = false) {
  if (room.stage === "lobby") {
    room.players.splice(seat, 1);
    return;
  }
  const player = room.players[seat];
  if (room.stage === "playing" && room.game) {
    if (!kicked && room.game.winner === null) rateForfeit(room, player);
    removePlayer(room.game, seat);
  }
  player.left = true;
  player.kicked = kicked;
}

function say(room: Room, from: Player, text: string, now: number) {
  if (!room.game) throw new RoomError(409, "Chat opens when the game starts.");
  const recent = room.chat.filter((message) => message.from === from && now - message.at < CHAT_BURST_MS);
  if (recent.length >= CHAT_BURST) throw new RoomError(429, "That is a lot of messages. Wait a few seconds.");
  const id = (room.chat.at(-1)?.id ?? 0) + 1;
  room.chat = [...room.chat, { id, from, text, at: now }].slice(-CHAT_KEPT);
  room.version += 1;
}

function join(room: Room, token: string, name: string, member: Member | null, now: number) {
  const entry = entryFor(room);
  if (room.queue || room.stage === "closed") throw new RoomError(409, "This game is not open to join.");
  if (entry === "none") throw new RoomError(409, "This game is full.");
  if (room.rated && !member) throw new RoomError(403, "Sign in to join. ELO counts in this game.");
  const everyone = [...room.players.filter((player) => !player.left), ...room.spectators];
  if (member && everyone.some((player) => player.account?.id === member.id)) {
    throw new RoomError(409, "Your account is already in this game.");
  }
  const player = newPlayer(token, name, member, everyone, now);
  if (entry === "play") room.players.push(player);
  else room.spectators.push(player);
  room.lastSeen = now;
}

export function actInRoom(
  code: string,
  network: string,
  token: string,
  action: RoomAction,
  now = Date.now(),
  member: Member | null = null,
): RoomView {
  const room = findRoom(code, network, token, now);

  if (action.type === "join") {
    if (!memberOf(room, token)) join(room, token, action.name, member, now);
    room.version += 1;
    return viewRoom(room, token, now);
  }
  const actor = memberOf(room, token);
  if (!actor) throw new RoomError(403, "You are not in this game.");
  if (action.type === "chat") {
    say(room, actor, action.text, now);
    return viewRoom(room, token, now);
  }

  const seat = seatOf(room, token);
  if (seat === -1) {
    if (action.type !== "leave") throw new RoomError(403, "You are watching. You play in the next round.");
    room.spectators = room.spectators.filter((player) => player.token !== token);
    room.version += 1;
    if (isEmpty(room)) store.rooms.delete(room.code);
    return viewRoom(room, token, now);
  }

  const requireHost = () => {
    if (hostSeat(room, now) !== seat) throw new RoomError(403, "Only the host can do that.");
  };
  const requireLobby = () => {
    if (room.stage !== "lobby") throw new RoomError(409, "This game has already started.");
  };

  const wasIntro = room.game?.duel?.intro;
  switch (action.type) {
    case "rules":
      requireHost();
      requireLobby();
      if (room.visibility === "private") room.cat = nextCatMode(room.cat, room.rules, action.rules);
      room.rules = action.rules;
      break;
    case "settings":
      requireHost();
      requireLobby();
      if (action.maxPlayers !== null && action.maxPlayers < room.players.length) {
        throw new RoomError(409, "There are already more players than that.");
      }
      if (action.rated && room.visibility !== "public" && room.players.some((player) => !player.account)) {
        throw new RoomError(409, "Everyone needs to be signed in before ELO can count.");
      }
      room.maxPlayers = action.maxPlayers;
      room.turnTimer = action.turnTimer;
      room.rated = action.rated && room.visibility !== "public";
      break;
    case "start":
      requireHost();
      requireLobby();
      if (room.players.length < 2) throw new RoomError(409, "You need at least two players.");
      startGame(room, now);
      break;
    case "vote":
      if (room.stage !== "voting") throw new RoomError(409, "The rematch vote is over.");
      room.players[seat].vote = action.yes;
      break;
    case "skip":
      requireHost();
      if (room.stage !== "voting") throw new RoomError(409, "There is no break to skip.");
      room.players[seat].vote ??= true;
      if (stayers(room, now).length === 0) throw new RoomError(409, "Nobody wants to play on.");
      nextRound(room, now);
      break;
    case "kick":
      requireHost();
      if (action.seat === seat || !room.players[action.seat] || room.players[action.seat].left) {
        throw new RoomError(400, "That player cannot be removed.");
      }
      dropPlayer(room, action.seat, true);
      break;
    case "leave":
      dropPlayer(room, seat);
      break;
    default: {
      if (room.stage !== "playing" || !room.game) throw new RoomError(409, "No game is running.");
      const mover = room.game.duel?.board.mover;
      const problem = applyAction(room.game, seat, action);
      if (problem) throw new RoomError(409, problem);
      if (action.type === "move") chargeMove(room, mover!, now - room.movedAt);
      if (!["uno", "catch", "ready", "bet"].includes(action.type)) restartClock(room, now);
    }
  }
  // The last answer starts the minigame, and a duelist who leaves ends it.
  if (room.game && wasIntro !== room.game.duel?.intro) restartClock(room, now);
  room.version += 1;
  settle(room, now);
  if (isEmpty(room)) store.rooms.delete(room.code);
  return viewRoom(room, token, now);
}
