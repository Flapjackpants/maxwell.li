import {
  GAME_CARDS,
  isGameCard,
  isParty,
  legalMoves,
  MAX_SIDES,
  newBoard,
  penaltyFor,
  placePenalty,
  playMove,
  type Board,
  type GameCard,
  type Result,
} from "./minigames.ts";

export const COLORS = ["red", "yellow", "green", "blue"] as const;
export type Color = (typeof COLORS)[number];
export type Value =
  | "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
  | "skip" | "reverse" | "draw2" | "wild" | "wild4"
  | "shuffle" | "swap" | "skipAll" | "discardAll" | "wild6" | "wild10" | "roulette"
  | GameCard;
export type Card = { color: Color | null; value: Value };

/** Lobbies without a limit stop here, so one room cannot overload the server. */
export const MAX_PLAYERS = 100;
/** Ten hands of seven. Bigger hands or more players add decks. */
const DEALT_PER_DECK = 70;
export const MIN_HAND_SIZE = 2;
export const MAX_HAND_SIZE = 20;

const PAIRED: Value[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw2"];

function wilds(value: Value, count: number): Card[] {
  return Array.from({ length: count }, () => ({ color: null, value }));
}

/** Every face a deck can hold: the classic 108 cards, then the special ones that rules turn on. */
export const CARDS: readonly Card[] = [
  ...COLORS.flatMap((color): Card[] => [
    { color, value: "0" },
    ...PAIRED.flatMap((value): Card[] => [{ color, value }, { color, value }]),
  ]),
  ...wilds("wild", 4),
  ...wilds("wild4", 4),
  ...wilds("shuffle", 2),
  ...wilds("swap", 2),
  ...COLORS.map((color): Card => ({ color, value: "skipAll" })),
  ...COLORS.map((color): Card => ({ color, value: "discardAll" })),
  ...wilds("wild6", 2),
  ...wilds("wild10", 2),
  ...wilds("roulette", 4),
  ...GAME_CARDS.flatMap((value) => wilds(value, 1)),
];

/** How many decks a game needs. */
export function decksFor(players: number, handSize: number): number {
  return Math.ceil((players * handSize) / DEALT_PER_DECK);
}

/** Large games use several decks, so a card's id is its face plus a multiple of the deck size. */
export function cardOf(id: number): Card {
  return CARDS[id % CARDS.length];
}

/** Cards the next player must draw for each kind of draw card. */
const DRAW_SIZE = { draw2: 2, wild4: 4, wild6: 6, wild10: 10 } as const;
type DrawKind = keyof typeof DRAW_SIZE;

function isDrawCard(value: Value): value is DrawKind {
  return value in DRAW_SIZE;
}

export type Rules = Record<GameCard, boolean> & {
  stackSame: boolean;
  /** A bigger draw card answers a smaller one. */
  fourOnTwo: boolean;
  counterDraws: boolean;
  /** A Skip that answers a penalty ends it instead of passing it on. Needs `counterDraws`. */
  skipCancels: boolean;
  sevenZero: boolean;
  /** Several cards of one number can go down in a single turn. */
  sets: boolean;
  /** Players with nothing to play draw by themselves, and UNO is always called. */
  automatic: boolean;
  /** Several draw cards, Skips or Reverses of one kind can go down in a single turn. Needs `sets`. */
  actionSets: boolean;
  /** The last winner starts the rematch. */
  winnerStarts: boolean;
  shuffleHands: boolean;
  swapHands: boolean;
  skipEveryone: boolean;
  discardAll: boolean;
  wildSix: boolean;
  wildTen: boolean;
  colorRoulette: boolean;
  /** Cards dealt to each player. */
  handSize: number;
};
/** The rules that are either on or off. */
export type Toggle = Exclude<keyof Rules, "handSize">;

export const DEFAULT_RULES: Rules = {
  stackSame: false,
  fourOnTwo: false,
  counterDraws: false,
  skipCancels: false,
  sevenZero: false,
  sets: false,
  automatic: false,
  actionSets: false,
  winnerStarts: false,
  shuffleHands: true,
  swapHands: true,
  skipEveryone: false,
  discardAll: false,
  wildSix: false,
  wildTen: false,
  colorRoulette: false,
  connect4: false,
  ultimate: false,
  gomoku: false,
  dots: false,
  rps: false,
  checkers: false,
  diamond: false,
  chess: false,
  chain: false,
  liar: false,
  star: false,
  handSize: 7,
};

const CARD_RULES: Partial<Record<Value, Toggle>> = {
  shuffle: "shuffleHands",
  swap: "swapHands",
  skipAll: "skipEveryone",
  discardAll: "discardAll",
  wild6: "wildSix",
  wild10: "wildTen",
  roulette: "colorRoulette",
};

/** The id of every card that these rules put in the game. */
export function cardsInPlay(rules: Rules, decks: number): number[] {
  return Array.from({ length: decks * CARDS.length }, (_, id) => id).filter((id) => {
    const { value } = cardOf(id);
    const rule = isGameCard(value) ? value : CARD_RULES[value];
    return rule === undefined || rules[rule];
  });
}

export type HandChange = { seat: number; change: number };

export type GameEvent =
  | { type: "play"; seat: number; cards: number[]; color: Color }
  | { type: "draw"; seat: number; count: number }
  | { type: "pass"; seat: number }
  | { type: "cancel"; seat: number }
  | { type: "uno"; seat: number }
  | { type: "caught"; seat: number; by: number }
  | { type: "swap"; seat: number; target: number }
  | { type: "rotate"; seat: number }
  | { type: "shuffle"; seat: number }
  | { type: "dump"; seat: number; count: number }
  | { type: "roulette"; seat: number; color: Color }
  /** `target` is null when the whole table plays. */
  | { type: "duel"; seat: number; target: number | null; kind: GameCard }
  /** `winner` is null for a tie. `duel` is how it ended. */
  | { type: "duelEnd"; seat: number; winner: number | null; duel: Duel }
  /** How many cards each bettor gained, or lost when negative. */
  | { type: "bets"; seat: number; changes: HandChange[] }
  /** What everyone below the first place drew after a minigame for the whole table. */
  | { type: "places"; seat: number; changes: HandChange[] }
  | { type: "left"; seat: number };

/** A bet on a seat. With `on` null it is a pass, or a bet that the viewer may not see yet. */
export type Bet = { on: number | null; count: number };

/** A minigame. While it runs, `turn` is the seat that moves in it. */
export type Duel = {
  kind: GameCard;
  /** By side: the challenged player, or several at once, then the one who played the card. */
  seats: number[];
  board: Board;
  /** The rules are showing and bets are open. Nobody can move yet. */
  intro: boolean;
  /** By side, whether they want to double the penalty. Null until they are ready. */
  double: (boolean | null)[];
  /** By seat. Null for anyone who has not answered. */
  bets: (Bet | null)[];
};

/** What a seat could not play when it last drew, and how many cards it has gained since. */
type Stuck = { color: Color; value: Value; fresh: number };

export type Game = {
  rules: Rules;
  decks: number;
  hands: number[][];
  /** The next card to draw is the last one. */
  deck: number[];
  /** The top card is the last one. */
  discard: number[];
  color: Color;
  turn: number;
  direction: 1 | -1;
  pending: number;
  pendingKind: DrawKind | null;
  /** The current player started drawing a penalty and can no longer answer it. */
  paying: boolean;
  /** Penalty cards the current player has drawn so far. The log gets them all at once. */
  paid: number;
  /** Color Roulette: the current player picks a color, then draws until it shows up. */
  roulette: Color | "choose" | null;
  /** The playable card the current player just drew and must play or keep. */
  drawn: number | null;
  /** The seat that called UNO ahead of playing its second-last card. */
  called: number | null;
  /** The seat that is on one card without calling UNO. */
  exposed: number | null;
  duel: Duel | null;
  winner: number | null;
  gone: boolean[];
  stuck: (Stuck | null)[];
  /** Cards both remaining players know a seat holds, after a two-player hand swap. */
  revealed: number[][];
  log: GameEvent[];
};

/** Enough for everything that happens between two updates. */
const VISIBLE_EVENTS = 24;

/** Everything one seat is allowed to see. */
export type View = Omit<Game, "hands" | "deck"> & {
  seat: number;
  hand: number[];
  counts: number[];
  deckCount: number;
  /** Events since the start, so a client can tell which ones in the log are new. */
  eventCount: number;
};

/** `then` lists the rest of a set, in the order it lands on the card. */
export type TurnAction =
  | { type: "play"; card: number; then?: number[]; color?: Color; target?: number }
  | { type: "roulette"; color: Color }
  | { type: "draw" }
  | { type: "pass" }
  | { type: "move"; cell: number };
/** What a player can answer during the intro of a minigame. */
export type IntroAction = { type: "ready"; double: boolean } | { type: "bet"; on: number | null; count: number };
export type Action = TurnAction | IntroAction | { type: "uno" } | { type: "catch" };

export type Rng = () => number;

export function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function isNumber(card: number): boolean {
  return /^\d$/.test(cardOf(card).value);
}

export function newGame(
  players: number,
  rules: Rules,
  rng: Rng = Math.random,
  starter = Math.floor(rng() * players),
): Game {
  const decks = decksFor(players, rules.handSize);
  const deck = shuffle(cardsInPlay(rules, decks), rng);
  const hands = Array.from({ length: players }, () => deck.splice(-rules.handSize));
  const firstIndex = deck.findIndex(isNumber);
  const [first] = deck.splice(firstIndex, 1);
  const game: Game = {
    rules: { ...rules },
    decks,
    hands,
    deck,
    discard: [first],
    color: cardOf(first).color!,
    turn: starter,
    direction: 1,
    pending: 0,
    pendingKind: null,
    paying: false,
    paid: 0,
    roulette: null,
    drawn: null,
    called: null,
    exposed: null,
    duel: null,
    winner: null,
    gone: hands.map(() => false),
    stuck: hands.map(() => null),
    revealed: hands.map(() => []),
    log: [],
  };
  settleTurn(game, rng);
  return game;
}

/** Hides the open pick of Rock Paper Scissors, the dice of others and, during the intro, what others bet. */
function duelFor(duel: Duel, seat: number): Duel {
  const { board, bets, intro, seats } = duel;
  const hideBet = (bet: Bet | null, i: number) => (intro && bet && i !== seat ? { on: null, count: 0 } : bet);
  const dice = board.dice.map((own, side) => (seats[side] === seat ? own : own.map(() => -1)));
  return {
    ...duel,
    board: { ...board, dice, secret: seat === seats[0] ? board.secret : null },
    bets: bets.map(hideBet),
  };
}

/** Seat -1 is a spectator, who sees no hand at all. */
export function viewFor(game: Game, seat: number): View {
  const { hands, deck, ...open } = game;
  return {
    ...open,
    drawn: game.turn === seat ? game.drawn : null,
    duel: game.duel && duelFor(game.duel, seat),
    revealed: seat === -1 ? hands.map(() => []) : game.revealed,
    log: game.log.slice(-VISIBLE_EVENTS),
    eventCount: game.log.length,
    seat,
    hand: hands[seat] ?? [],
    counts: hands.map((hand) => hand.length),
    deckCount: deck.length,
  };
}

type Table = Pick<
  Game,
  "rules" | "discard" | "color" | "pending" | "pendingKind" | "paying" | "roulette" | "drawn" | "duel"
>;

/** Whether the current player may play this card now. */
export function canPlay(table: Table, card: number): boolean {
  const { color, value } = cardOf(card);
  if (table.paying || table.roulette || table.duel) return false;
  if (table.drawn !== null && table.drawn !== card) return false;
  if (table.pending > 0) {
    if (value === "skip" || value === "reverse") return table.rules.counterDraws;
    if (value === table.pendingKind) return table.rules.stackSame;
    return (
      table.rules.fourOnTwo && isDrawCard(value) &&
      DRAW_SIZE[value] > DRAW_SIZE[table.pendingKind!]
    );
  }
  const top = cardOf(table.discard[table.discard.length - 1]);
  return color === null || color === table.color || value === top.value;
}

/** Other cards in the hand that can join this one in a set. */
export function setMates(rules: Rules, hand: number[], card: number): number[] {
  const { value } = cardOf(card);
  const isAction = isDrawCard(value) || value === "skip" || value === "reverse";
  if (!rules.sets || !(isNumber(card) || (isAction && rules.actionSets))) return [];
  return hand.filter((id) => id !== card && cardOf(id).value === value);
}

/** The cards that Discard All takes along. */
function dumpedWith(hand: number[], card: number): number[] {
  const { color, value } = cardOf(card);
  if (value !== "discardAll") return [];
  return hand.filter((id) => id !== card && cardOf(id).color === color);
}

/** Whether the current player can get down to one card with this turn. */
export function canReachOne(table: Table, hand: number[]): boolean {
  if (hand.length === 2) return true;
  return hand.some(
    (card) =>
      canPlay(table, card) &&
      setMates(table.rules, hand, card).length + dumpedWith(hand, card).length + 1 >=
        hand.length - 1,
  );
}

/** Whether playing this card means picking a color. Color Roulette leaves that to its victim. */
export function needsColor(card: number): boolean {
  const { color, value } = cardOf(card);
  return color === null && value !== "roulette";
}

/** Seats to swap hands with or to challenge, or none when this play does neither. */
export function targetsFor(
  view: Pick<View, "rules" | "gone" | "hand" | "seat">,
  card: number,
  played = 1,
): number[] {
  const { value } = cardOf(card);
  const aimed = value === "swap" || (isGameCard(value) && !isParty(value)) || (value === "7" && view.rules.sevenZero);
  if (!aimed || view.hand.length <= played) return [];
  return view.gone.flatMap((gone, seat) => (gone || seat === view.seat ? [] : [seat]));
}

/**
 * Every distinct move the viewer can make. Two copies of one card count as one move.
 * Sets are listed complete, once for each color they can end on.
 */
export function turnActions(view: View): TurnAction[] {
  if (view.turn !== view.seat || view.winner !== null) return [];
  if (view.duel) {
    const { kind, board, intro } = view.duel;
    return intro ? [] : legalMoves(kind, board).map((cell) => ({ type: "move", cell }));
  }
  if (view.roulette === "choose") return COLORS.map((color) => ({ type: "roulette", color }));
  const actions: TurnAction[] = [];
  const faces = new Set<string>();
  const addPlays = (play: Extract<TurnAction, { type: "play" }>) => {
    const targets = targetsFor(view, play.card, 1 + (play.then?.length ?? 0));
    for (const color of needsColor(play.card) ? COLORS : [undefined]) {
      if (targets.length === 0) actions.push({ ...play, color });
      for (const target of targets) actions.push({ ...play, color, target });
    }
  };
  for (const last of view.hand) {
    const { color, value } = cardOf(last);
    const mates = setMates(view.rules, view.hand, last);
    const card = mates.find((id) => canPlay(view, id));
    if (card === undefined || faces.has(`set ${color}${value}`)) continue;
    faces.add(`set ${color}${value}`);
    const then = [...mates.filter((id) => id !== card), last];
    addPlays({ type: "play", card, then });
  }
  for (const card of view.hand) {
    const { color, value } = cardOf(card);
    const face = `${color}${value}`;
    if (faces.has(face) || !canPlay(view, card)) continue;
    faces.add(face);
    addPlays({ type: "play", card });
  }
  actions.push(view.drawn === null ? { type: "draw" } : { type: "pass" });
  return actions;
}

function activeSeats(game: Game): number[] {
  return game.gone.flatMap((gone, seat) => (gone ? [] : [seat]));
}

/** Everyone else, in the order of their turns after this seat. */
function nextSeats({ hands, gone, direction }: Game, seat: number): number[] {
  const count = hands.length;
  return hands
    .slice(1)
    .map((_, i) => (seat + direction * (i + 1) + count * 2) % count)
    .filter((other) => !gone[other]);
}

function advance(game: Game, steps: number) {
  const seats = game.hands.length;
  for (let i = 0; i < steps; i += 1) {
    do {
      game.turn = (game.turn + game.direction + seats) % seats;
    } while (game.gone[game.turn]);
  }
}

function give(game: Game, seat: number, count: number, rng: Rng): number[] {
  const cards: number[] = [];
  while (cards.length < count) {
    if (game.deck.length === 0) {
      game.deck = shuffle(game.discard.splice(0, game.discard.length - 1), rng);
    }
    const card = game.deck.pop();
    if (card === undefined) break;
    cards.push(card);
  }
  game.hands[seat].push(...cards);
  const stuck = game.stuck[seat];
  if (stuck) stuck.fresh += cards.length;
  return cards;
}

function clearDebt(game: Game) {
  game.pending = 0;
  game.pendingKind = null;
  game.paying = false;
  game.paid = 0;
  game.roulette = null;
}

/** Draws one card of a penalty. The turn passes once the whole penalty is paid. */
function payOne(game: Game, rng: Rng) {
  const seat = game.turn;
  const cards = give(game, seat, 1, rng);
  game.paying = true;
  game.paid += cards.length;
  let done = cards.length === 0;
  if (game.roulette) {
    done ||= cardOf(cards[0]).color === game.roulette;
  } else {
    game.pending -= 1;
    done ||= game.pending === 0;
  }
  if (!done) return;
  game.log.push({ type: "draw", seat, count: game.paid });
  clearDebt(game);
  advance(game, 1);
}

/** Draws one card for the current player. The turn passes unless that card can be played. */
function drawOne(game: Game, rng: Rng): number {
  const seat = game.turn;
  const { value } = cardOf(game.discard[game.discard.length - 1]);
  const cards = give(game, seat, 1, rng);
  const playable = cards.length > 0 && canPlay(game, cards[0]);
  game.stuck[seat] = { color: game.color, value, fresh: playable ? 1 : 0 };
  game.log.push({ type: "draw", seat, count: cards.length });
  if (playable) game.drawn = cards[0];
  else advance(game, 1);
  return cards.length;
}

/** With automatic draws, takes every draw a player has no say in until there is a decision to make. */
function settleTurn(game: Game, rng: Rng) {
  if (!game.rules.automatic || game.duel) return;
  let emptyDraws = 0;
  while (game.winner === null && !game.hands[game.turn].some((card) => canPlay(game, card))) {
    if (game.roulette === "choose") return;
    if (game.pending > 0 || game.roulette) {
      payOne(game, rng);
    } else {
      // With every card in someone's hand, automatic draws would go around forever.
      if (emptyDraws >= activeSeats(game).length) return;
      emptyDraws = drawOne(game, rng) === 0 ? emptyDraws + 1 : 0;
    }
  }
}

/** Moves whole hands: the hand at from[i] goes to to[i]. */
function moveHands(game: Game, from: number[], to: number[]) {
  const hands = from.map((seat) => game.hands[seat]);
  const stuck = from.map((seat) => game.stuck[seat]);
  to.forEach((seat, i) => {
    game.hands[seat] = hands[i];
    game.stuck[seat] = stuck[i];
  });
  if (from.length === 2 && activeSeats(game).length === 2) {
    for (const seat of to) game.revealed[seat] = [...game.hands[seat]];
  }
}

/** Collects every hand, shuffles them together and deals them out from the next player on. */
function shuffleHands(game: Game, rng: Rng) {
  const seats = activeSeats(game);
  const start = seats.indexOf(game.turn);
  const cards = shuffle(seats.flatMap((seat) => game.hands[seat]), rng);
  for (const seat of seats) {
    game.hands[seat] = [];
    game.stuck[seat] = null;
    game.revealed[seat] = [];
  }
  cards.forEach((card, i) => {
    const step = (start + game.direction * (i + 1)) % seats.length;
    game.hands[seats[(step + seats.length) % seats.length]].push(card);
  });
}

// ─── Minigames ───────────────────────────────────────────────────────────────

/** The most cards a hand of this size can bet. */
export function maxBet(cards: number): number {
  return Math.floor(cards / 2);
}

/** Cards to draw for a wrong bet: the bet and half as much again. */
export function wrongBetCost(count: number): number {
  return Math.floor(count * 1.5);
}

/** Whether the intro still waits for this seat, which holds this many cards. */
export function owesAnswer(duel: Duel, seat: number, cards: number): boolean {
  const side = duel.seats.indexOf(seat);
  if (!duel.intro) return false;
  if (side !== -1) return duel.double[side] === null;
  return !isParty(duel.kind) && duel.bets[seat] === null && maxBet(cards) > 0;
}

export function isDoubled({ kind, double }: Duel): boolean {
  return !isParty(kind) && double.every((wish) => wish === true);
}

function startWhenAnswered(game: Game, duel: Duel) {
  if (!game.hands.some((hand, seat) => owesAnswer(duel, seat, hand.length))) duel.intro = false;
}

function actInDuel(game: Game, duel: Duel, seat: number, action: Action, rng: Rng): string | null {
  const { kind, seats, board } = duel;
  const side = seats.indexOf(seat);
  if (action.type === "ready" || action.type === "bet") {
    if (!duel.intro) return "The minigame has already started.";
    if (action.type === "ready") {
      if (side === -1) return "You are not in this minigame.";
      if (duel.double[side] !== null) return "You are ready already.";
      duel.double[side] = action.double;
    } else {
      const { on, count } = action;
      if (isParty(kind)) return "There are no bets on this minigame.";
      if (side !== -1) return "You cannot bet on your own minigame.";
      if (duel.bets[seat]) return "You have bet already.";
      if (on === null) {
        duel.bets[seat] = { on, count: 0 };
      } else {
        if (!seats.includes(on)) return "Bet on one of the two players.";
        if (!Number.isInteger(count) || count < 1 || count > maxBet(game.hands[seat].length)) {
          return "You can bet up to half of your cards.";
        }
        duel.bets[seat] = { on, count };
      }
    }
    startWhenAnswered(game, duel);
    return null;
  }
  if (duel.intro) return "The minigame has not started yet.";
  if (game.turn !== seat) return "It is not your turn.";
  if (action.type !== "move") return "Finish the minigame first.";
  if (!legalMoves(kind, board).includes(action.cell)) return "You cannot move there.";
  game.exposed = null;
  playMove(kind, board, action.cell, rng);
  if (board.result === null) game.turn = seats[board.mover];
  else endDuel(game, board.result, rng);
  return null;
}

/** Cards from right bets go to the players who bet wrong, then the deck covers what is missing. */
function settleBets(game: Game, { seats, bets }: Duel, winner: number, rng: Rng) {
  const changes: HandChange[] = [];
  const pool: number[] = [];
  const placed = bets.flatMap((bet, seat) => (bet?.on != null && !game.gone[seat] ? [{ ...bet, seat }] : []));
  for (const { on, count, seat } of placed) {
    if (on !== winner) continue;
    const lost = shuffle([...game.hands[seat]], rng).slice(0, count);
    game.hands[seat] = game.hands[seat].filter((card) => !lost.includes(card));
    game.revealed[seat] = game.revealed[seat].filter((card) => !lost.includes(card));
    pool.push(...lost);
    changes.push({ seat, change: -count });
  }
  shuffle(pool, rng);
  for (const { on, count, seat } of placed) {
    if (on === winner) continue;
    const cost = wrongBetCost(count);
    const won = pool.splice(0, cost);
    game.hands[seat].push(...won);
    const stuck = game.stuck[seat];
    if (stuck) stuck.fresh += won.length;
    const drawn = give(game, seat, cost - won.length, rng);
    changes.push({ seat, change: won.length + drawn.length });
  }
  game.deck.unshift(...pool);
  if (changes.length > 0) game.log.push({ type: "bets", seat: seats[1], changes });
}

/** Everyone below the first place draws: more for a worse place, and more after a longer game. */
function settlePlaces(game: Game, { seats, board }: Duel, rng: Rng) {
  const changes = seats
    .map((seat, side) => {
      const count = placePenalty(board.moves, board.places[side] ?? 0, seats.length);
      return { seat, change: give(game, seat, count, rng).length };
    })
    .filter(({ change }) => change > 0);
  if (changes.length > 0) game.log.push({ type: "places", seat: seats[seats.length - 1], changes });
}

/** Settles the minigame and hands the turn to the player after the challenger. */
export function endDuel(game: Game, result: Result, rng: Rng, penalty?: number) {
  const duel = game.duel!;
  const { kind, seats, board } = duel;
  const challenger = seats[seats.length - 1];
  const winner = result === "tie" ? null : seats[result];
  game.duel = null;
  game.exposed = null;
  game.turn = challenger;
  game.log.push({ type: "duelEnd", seat: challenger, winner, duel });
  if (isParty(kind)) {
    settlePlaces(game, duel, rng);
  } else if (winner !== null) {
    settleBets(game, duel, winner, rng);
    const loser = seats[result === 0 ? 1 : 0];
    const full = penalty ?? penaltyFor(board.moves, isDoubled(duel));
    // Playing a game card should be worth the risk, so the challenger pays half.
    const cards = give(game, loser, loser === challenger ? Math.floor(full / 2) : full, rng);
    game.log.push({ type: "draw", seat: loser, count: cards.length });
  }
  advance(game, 1);
  settleTurn(game, rng);
}

/** Starts the minigame for everyone, whoever has not answered yet. */
export function endIntro(game: Game) {
  if (game.duel) game.duel.intro = false;
}

// ─── Actions ─────────────────────────────────────────────────────────────────

function playCard(
  game: Game,
  seat: number,
  action: Extract<Action, { type: "play" }>,
  rng: Rng,
): string | null {
  const { card, then = [] } = action;
  const hand = game.hands[seat];
  const cards = [card, ...then];
  if (!cards.every((id) => hand.includes(id))) return "You do not have that card.";
  if (!canPlay(game, card)) return "You cannot play that card now.";
  const mates = setMates(game.rules, hand, card);
  if (new Set(cards).size !== cards.length || !then.every((id) => mates.includes(id))) {
    return "Those cards cannot be played together.";
  }

  const { value } = cardOf(card);
  const nextColor = needsColor(card)
    ? action.color
    : (cardOf(cards[cards.length - 1]).color ?? game.color);
  if (!nextColor) return "Pick a color.";

  const targets = targetsFor({ rules: game.rules, gone: game.gone, hand, seat }, card, cards.length);
  const target = targets.length === 1 ? targets[0] : action.target;
  if (targets.length > 0 && (target === undefined || !targets.includes(target))) {
    return isGameCard(value) ? "Pick a player to challenge." : "Pick a player to swap hands with.";
  }

  const calledUno = game.called === seat;
  const countering = game.pending > 0;
  const stuck = game.stuck[seat];
  const dumped = dumpedWith(hand, card);
  const used = [...dumped, ...cards];
  for (const id of used) {
    const face = cardOf(id);
    if (
      stuck && stuck.fresh > 0 &&
      (face.color === null || face.color === stuck.color || face.value === stuck.value)
    ) {
      stuck.fresh -= 1;
    }
    hand.splice(hand.indexOf(id), 1);
  }
  game.revealed[seat] = game.revealed[seat].filter((id) => !used.includes(id));
  game.discard.push(...used);
  game.color = nextColor;
  game.drawn = null;
  game.called = null;
  game.exposed = null;
  game.log.push({ type: "play", seat, cards, color: nextColor });
  if (dumped.length > 0) game.log.push({ type: "dump", seat, count: dumped.length });

  if (hand.length === 0) {
    game.winner = seat;
    return null;
  }

  let steps = 1;
  // A set of Skips never reaches around to the player who put it down.
  if (value === "skip" && !countering) steps = Math.min(1 + cards.length, activeSeats(game).length);
  if (value === "skip" && countering && game.rules.skipCancels) {
    clearDebt(game);
    game.log.push({ type: "cancel", seat });
  }
  if (value === "skipAll") steps = 0;
  if (value === "reverse") {
    if (cards.length % 2 === 1) game.direction = game.direction === 1 ? -1 : 1;
    if (!countering && activeSeats(game).length === 2) steps = 2;
  }
  if (isDrawCard(value)) {
    game.pending += DRAW_SIZE[value] * cards.length;
    game.pendingKind = value;
  }
  if (value === "roulette") game.roulette = "choose";
  if (targets.length > 0 && !isGameCard(value)) {
    moveHands(game, [seat, target!], [target!, seat]);
    game.log.push({ type: "swap", seat, target: target! });
  }
  if (value === "0" && game.rules.sevenZero) {
    const seats = activeSeats(game);
    const shift = (i: number) => seats[(i + game.direction + seats.length) % seats.length];
    moveHands(game, seats, seats.map((_, i) => shift(i)));
    game.log.push({ type: "rotate", seat });
  }

  if (value === "shuffle") {
    shuffleHands(game, rng);
    game.log.push({ type: "shuffle", seat });
  } else if (game.hands[seat].length === 1) {
    // Nobody can foresee what a shuffle deals them, so it never leaves anyone open to a catch.
    if (calledUno || game.rules.automatic) game.log.push({ type: "uno", seat });
    else game.exposed = seat;
  }
  if (isGameCard(value)) {
    const seats = isParty(value) ? [...nextSeats(game, seat).slice(0, MAX_SIDES - 1), seat] : [target!, seat];
    // Two players would leave most of the star empty, so they get the small board.
    const kind = value === "star" && seats.length === 2 ? "diamond" : value;
    game.duel = {
      kind,
      seats,
      board: newBoard(kind, seats.length, rng),
      intro: true,
      double: seats.map(() => null),
      bets: game.hands.map(() => null),
    };
    game.turn = seats[0];
    game.log.push({ type: "duel", seat, target: isParty(kind) ? null : seats[0], kind });
    return null;
  }
  advance(game, steps);
  settleTurn(game, rng);
  return null;
}

/** Applies one action in place. Returns the reason when the action is not allowed. */
export function applyAction(
  game: Game,
  seat: number,
  action: Action,
  rng: Rng = Math.random,
): string | null {
  if (game.winner !== null) return "The game is over.";
  if (game.gone[seat]) return "You left this game.";

  if (action.type === "uno") {
    if (game.exposed === seat) {
      game.exposed = null;
      game.log.push({ type: "uno", seat });
      return null;
    }
    if (game.turn !== seat || game.duel || !canReachOne(game, game.hands[seat])) {
      return "Call UNO when you are about to have one card.";
    }
    game.called = seat;
    return null;
  }

  if (action.type === "catch") {
    const target = game.exposed;
    if (target === null || target === seat) return "There is nobody to catch.";
    game.exposed = null;
    give(game, target, 2, rng);
    game.log.push({ type: "caught", seat: target, by: seat });
    return null;
  }

  if (game.duel) return actInDuel(game, game.duel, seat, action, rng);
  if (action.type === "move" || action.type === "ready" || action.type === "bet") return "The minigame is over.";

  if (game.turn !== seat) return "It is not your turn.";
  if (action.type === "play") return playCard(game, seat, action, rng);

  if (action.type === "roulette") {
    if (game.roulette !== "choose") return "There is no color to pick.";
    game.roulette = game.color = action.color;
    game.exposed = null;
    game.log.push({ type: "roulette", seat, color: action.color });
    settleTurn(game, rng);
    return null;
  }
  if (game.roulette === "choose") return "Pick a color first.";

  if (action.type === "pass") {
    if (game.drawn === null) return "Draw a card first.";
    game.drawn = null;
    game.called = null;
    game.exposed = null;
    game.log.push({ type: "pass", seat });
    advance(game, 1);
    settleTurn(game, rng);
    return null;
  }

  if (game.drawn !== null) return "Play the card you drew, or keep it.";
  game.called = null;
  game.exposed = null;
  if (game.pending > 0 || game.roulette) payOne(game, rng);
  else drawOne(game, rng);
  settleTurn(game, rng);
  return null;
}

/** Takes a player out mid-game. Their cards go under the deck. */
export function removePlayer(game: Game, seat: number, rng: Rng = Math.random) {
  if (game.gone[seat] || game.winner !== null) return;
  game.gone[seat] = true;
  game.deck.unshift(...game.hands[seat]);
  game.hands[seat] = [];
  game.revealed[seat] = [];
  game.stuck[seat] = null;
  if (game.exposed === seat) game.exposed = null;
  game.log.push({ type: "left", seat });

  const left = activeSeats(game);
  if (left.length === 1) {
    game.winner = left[0];
    game.duel = null;
    return;
  }
  const { duel } = game;
  const ended = duel !== null && duel.seats.includes(seat);
  if (duel && ended) {
    // Nobody pays for a minigame that was not finished.
    game.duel = null;
    game.turn = duel.seats[duel.seats.length - 1];
  } else if (duel) {
    duel.bets[seat] = null;
    startWhenAnswered(game, duel);
  }
  if (game.turn === seat || ended) {
    game.drawn = null;
    game.called = null;
    clearDebt(game);
    advance(game, 1);
    settleTurn(game, rng);
  }
}
