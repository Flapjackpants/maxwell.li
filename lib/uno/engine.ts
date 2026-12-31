export const COLORS = ["red", "yellow", "green", "blue"] as const;
export type Color = (typeof COLORS)[number];
export type Value =
  | "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
  | "skip" | "reverse" | "draw2" | "wild" | "wild4";
export type Card = { color: Color | null; value: Value };

export const MAX_PLAYERS = 10;
const HAND_SIZE = 7;

const PAIRED: Value[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw2"];

/** Every card in the 108-card deck. A card's id is its index here. */
export const CARDS: readonly Card[] = [
  ...COLORS.flatMap((color): Card[] => [
    { color, value: "0" },
    ...PAIRED.flatMap((value): Card[] => [{ color, value }, { color, value }]),
  ]),
  ...Array.from({ length: 4 }, (): Card => ({ color: null, value: "wild" })),
  ...Array.from({ length: 4 }, (): Card => ({ color: null, value: "wild4" })),
];

export type Rules = {
  stackSame: boolean;
  fourOnTwo: boolean;
  counterDraws: boolean;
  sevenZero: boolean;
  /** Several cards of one number can go down in a single turn. */
  sets: boolean;
  /** Players with nothing to play draw by themselves, and UNO is always called. */
  automatic: boolean;
};

export const DEFAULT_RULES: Rules = {
  stackSame: false,
  fourOnTwo: false,
  counterDraws: false,
  sevenZero: false,
  sets: false,
  automatic: false,
};

export type GameEvent =
  | { type: "play"; seat: number; cards: number[]; color: Color }
  | { type: "draw"; seat: number; count: number }
  | { type: "pass"; seat: number }
  | { type: "uno"; seat: number }
  | { type: "caught"; seat: number; by: number }
  | { type: "swap"; seat: number; target: number }
  | { type: "rotate"; seat: number }
  | { type: "left"; seat: number };

/** What a seat could not play when it last drew, and how many cards it has gained since. */
type Stuck = { color: Color; value: Value; fresh: number };

export type Game = {
  rules: Rules;
  hands: number[][];
  /** The next card to draw is the last one. */
  deck: number[];
  /** The top card is the last one. */
  discard: number[];
  color: Color;
  turn: number;
  direction: 1 | -1;
  pending: number;
  pendingKind: "draw2" | "wild4" | null;
  /** The playable card the current player just drew and must play or keep. */
  drawn: number | null;
  /** The seat that called UNO ahead of playing its second-last card. */
  called: number | null;
  /** The seat that is on one card without calling UNO. */
  exposed: number | null;
  winner: number | null;
  gone: boolean[];
  stuck: (Stuck | null)[];
  /** Cards both remaining players know a seat holds, after a two-player hand swap. */
  revealed: number[][];
  log: GameEvent[];
};

const VISIBLE_EVENTS = 6;

/** Everything one seat is allowed to see. */
export type View = Omit<Game, "hands" | "deck"> & {
  seat: number;
  hand: number[];
  counts: number[];
  deckCount: number;
};

/** `then` lists the rest of a set, in the order it lands on the card. */
export type TurnAction =
  | { type: "play"; card: number; then?: number[]; color?: Color; target?: number }
  | { type: "draw" }
  | { type: "pass" };
export type Action = TurnAction | { type: "uno" } | { type: "catch" };

export type Rng = () => number;

export function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function isNumber(card: number): boolean {
  return /^\d$/.test(CARDS[card].value);
}

export function newGame(players: number, rules: Rules, rng: Rng = Math.random): Game {
  const deck = shuffle(CARDS.map((_, id) => id), rng);
  const hands = Array.from({ length: players }, () => deck.splice(-HAND_SIZE));
  const firstIndex = deck.findIndex(isNumber);
  const [first] = deck.splice(firstIndex, 1);
  const game: Game = {
    rules: { ...rules },
    hands,
    deck,
    discard: [first],
    color: CARDS[first].color!,
    turn: Math.floor(rng() * players),
    direction: 1,
    pending: 0,
    pendingKind: null,
    drawn: null,
    called: null,
    exposed: null,
    winner: null,
    gone: hands.map(() => false),
    stuck: hands.map(() => null),
    revealed: hands.map(() => []),
    log: [],
  };
  settleTurn(game, rng);
  return game;
}

export function viewFor(game: Game, seat: number): View {
  const { hands, deck, ...open } = game;
  return {
    ...open,
    drawn: game.turn === seat ? game.drawn : null,
    log: game.log.slice(-VISIBLE_EVENTS),
    seat,
    hand: hands[seat],
    counts: hands.map((hand) => hand.length),
    deckCount: deck.length,
  };
}

type Table = Pick<
  Game,
  "rules" | "discard" | "color" | "pending" | "pendingKind" | "drawn"
>;

/** Whether the current player may play this card now. */
export function canPlay(table: Table, card: number): boolean {
  const { color, value } = CARDS[card];
  if (table.drawn !== null && table.drawn !== card) return false;
  if (table.pending > 0) {
    if (value === "skip" || value === "reverse") return table.rules.counterDraws;
    if (value === table.pendingKind) return table.rules.stackSame;
    return value === "wild4" && table.pendingKind === "draw2" && table.rules.fourOnTwo;
  }
  const top = CARDS[table.discard[table.discard.length - 1]];
  return color === null || color === table.color || value === top.value;
}

/** Other cards in the hand that can join this one in a set. */
export function setMates(rules: Rules, hand: number[], card: number): number[] {
  if (!rules.sets || !isNumber(card)) return [];
  return hand.filter((id) => id !== card && CARDS[id].value === CARDS[card].value);
}

/** Whether the current player can get down to one card with this turn. */
export function canReachOne(table: Table, hand: number[]): boolean {
  if (hand.length === 2) return true;
  return hand.some(
    (card) =>
      canPlay(table, card) && setMates(table.rules, hand, card).length + 1 >= hand.length - 1,
  );
}

/** Seats a 7 can swap with, or none when this play does not swap. */
export function swapTargets(
  view: Pick<View, "rules" | "gone" | "hand" | "seat">,
  card: number,
  played = 1,
): number[] {
  if (!view.rules.sevenZero || CARDS[card].value !== "7" || view.hand.length <= played) return [];
  return view.gone.flatMap((gone, seat) => (gone || seat === view.seat ? [] : [seat]));
}

/**
 * Every distinct move the viewer can make. Two copies of one card count as one move.
 * Sets are listed complete, once for each color they can end on.
 */
export function turnActions(view: View): TurnAction[] {
  if (view.turn !== view.seat || view.winner !== null) return [];
  const actions: TurnAction[] = [];
  const faces = new Set<string>();
  for (const last of view.hand) {
    const { color, value } = CARDS[last];
    const mates = setMates(view.rules, view.hand, last);
    const card = mates.find((id) => canPlay(view, id));
    if (card === undefined || faces.has(`set ${color}${value}`)) continue;
    faces.add(`set ${color}${value}`);
    const then = [...mates.filter((id) => id !== card), last];
    const targets = swapTargets(view, card, mates.length + 1);
    if (targets.length === 0) actions.push({ type: "play", card, then });
    for (const target of targets) actions.push({ type: "play", card, then, target });
  }
  for (const card of view.hand) {
    const { color, value } = CARDS[card];
    const face = `${color}${value}`;
    if (faces.has(face) || !canPlay(view, card)) continue;
    faces.add(face);
    const targets = swapTargets(view, card);
    if (color === null) {
      for (const choice of COLORS) actions.push({ type: "play", card, color: choice });
    } else if (targets.length > 0) {
      for (const target of targets) actions.push({ type: "play", card, target });
    } else {
      actions.push({ type: "play", card });
    }
  }
  actions.push(view.drawn === null ? { type: "draw" } : { type: "pass" });
  return actions;
}

function activeSeats(game: Game): number[] {
  return game.gone.flatMap((gone, seat) => (gone ? [] : [seat]));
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

/** A player who cannot answer a pending draw takes it and loses the turn. */
function takePenalty(game: Game, rng: Rng) {
  const seat = game.turn;
  const cards = give(game, seat, game.pending, rng);
  game.log.push({ type: "draw", seat, count: cards.length });
  game.pending = 0;
  game.pendingKind = null;
  advance(game, 1);
}

/** Draws one card for the current player. The turn passes unless that card can be played. */
function drawOne(game: Game, rng: Rng): number {
  const seat = game.turn;
  const { value } = CARDS[game.discard[game.discard.length - 1]];
  const cards = give(game, seat, 1, rng);
  const playable = cards.length > 0 && canPlay(game, cards[0]);
  game.stuck[seat] = { color: game.color, value, fresh: playable ? 1 : 0 };
  game.log.push({ type: "draw", seat, count: cards.length });
  if (playable) game.drawn = cards[0];
  else advance(game, 1);
  return cards.length;
}

/** Takes the draws a player has no say in, until somebody has a decision to make. */
function settleTurn(game: Game, rng: Rng) {
  let emptyDraws = 0;
  while (game.winner === null && !game.hands[game.turn].some((card) => canPlay(game, card))) {
    if (game.pending > 0) {
      takePenalty(game, rng);
    } else {
      // With every card in someone's hand, automatic draws would go around forever.
      if (!game.rules.automatic || emptyDraws >= activeSeats(game).length) return;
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

  const { value } = CARDS[card];
  const nextColor = CARDS[cards[cards.length - 1]].color ?? action.color;
  if (!nextColor) return "Pick a color.";

  const targets = swapTargets({ rules: game.rules, gone: game.gone, hand, seat }, card, cards.length);
  const target = targets.length === 1 ? targets[0] : action.target;
  if (targets.length > 0 && (target === undefined || !targets.includes(target))) {
    return "Pick a player to swap hands with.";
  }

  const calledUno = game.called === seat;
  const countering = game.pending > 0;
  const stuck = game.stuck[seat];
  for (const id of cards) {
    const { color } = CARDS[id];
    if (
      stuck && stuck.fresh > 0 &&
      (color === null || color === stuck.color || value === stuck.value)
    ) {
      stuck.fresh -= 1;
    }
    hand.splice(hand.indexOf(id), 1);
  }
  game.revealed[seat] = game.revealed[seat].filter((id) => !cards.includes(id));
  game.discard.push(...cards);
  game.color = nextColor;
  game.drawn = null;
  game.called = null;
  game.exposed = null;
  game.log.push({ type: "play", seat, cards, color: nextColor });

  if (hand.length === 0) {
    game.winner = seat;
    return null;
  }

  let steps = 1;
  if (value === "skip" && !countering) steps = 2;
  if (value === "reverse") {
    game.direction = game.direction === 1 ? -1 : 1;
    if (!countering && activeSeats(game).length === 2) steps = 2;
  }
  if (value === "draw2" || value === "wild4") {
    game.pending += value === "draw2" ? 2 : 4;
    game.pendingKind = value;
  }
  if (targets.length > 0) {
    moveHands(game, [seat, target!], [target!, seat]);
    game.log.push({ type: "swap", seat, target: target! });
  }
  if (value === "0" && game.rules.sevenZero) {
    const seats = activeSeats(game);
    const shift = (i: number) => seats[(i + game.direction + seats.length) % seats.length];
    moveHands(game, seats, seats.map((_, i) => shift(i)));
    game.log.push({ type: "rotate", seat });
  }

  if (game.hands[seat].length === 1) {
    if (calledUno || game.rules.automatic) game.log.push({ type: "uno", seat });
    else game.exposed = seat;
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
    if (game.turn !== seat || !canReachOne(game, game.hands[seat])) {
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

  if (game.turn !== seat) return "It is not your turn.";
  if (action.type === "play") return playCard(game, seat, action, rng);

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
  if (game.pending > 0) takePenalty(game, rng);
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
    return;
  }
  if (game.turn === seat) {
    game.drawn = null;
    game.called = null;
    advance(game, 1);
    settleTurn(game, rng);
  }
}
