import {
  applyAction,
  canPlay,
  cardOf,
  cardsInPlay,
  COLORS,
  endDuel,
  needsColor,
  setMates,
  shuffle,
  targetsFor,
  turnActions,
  type Color,
  type Duel,
  type Game,
  type IntroAction,
  type Rng,
  type TurnAction,
  type View,
} from "./engine.ts";
import { copyBoard, GOMOKU_SIZE, legalMoves, playMove, type Board, type GameCard } from "./minigames.ts";

const MAX_PLAYOUT_TURNS = 600;
const EXPLORATION = 0.7;
/** People may draw with a playable card in hand, so the inference is not certain. */
const TRUST_INFERENCE = 0.9;
/** What a minigame costs its loser while playing a deal to the end. Playing the minigame too would take too long. */
const USUAL_PENALTY = 4;

/** Deals the cards the viewer cannot see into one plausible full game. */
function dealUnseen(view: View, rng: Rng): Game {
  const seen = new Set([...view.hand, ...view.discard, ...view.revealed.flat()]);
  const unseen = shuffle(
    cardsInPlay(view.rules, view.decks).filter((id) => !seen.has(id)),
    rng,
  );

  const hands = view.counts.map((count, seat) => {
    if (seat === view.seat) return [...view.hand];
    const hand = [...view.revealed[seat]];
    const stuck = view.stuck[seat];
    let limited = stuck ? count - hand.length - stuck.fresh : 0;
    while (hand.length < count) {
      let index = unseen.length - 1;
      if (stuck && limited > 0 && rng() < TRUST_INFERENCE) {
        const fits = unseen.findLastIndex((id) => {
          const { color, value } = cardOf(id);
          return color !== null && color !== stuck.color && value !== stuck.value;
        });
        if (fits !== -1) index = fits;
      }
      limited -= 1;
      hand.push(...unseen.splice(index, 1));
    }
    return hand;
  });

  return {
    rules: view.rules,
    decks: view.decks,
    hands,
    deck: unseen,
    discard: [...view.discard],
    color: view.color,
    turn: view.turn,
    direction: view.direction,
    pending: view.pending,
    pendingKind: view.pendingKind,
    paying: view.paying,
    paid: view.paid,
    roulette: view.roulette,
    drawn: view.drawn,
    called: null,
    exposed: null,
    duel: null,
    winner: null,
    gone: view.gone,
    stuck: view.stuck.map(() => null),
    revealed: view.revealed.map(() => []),
    log: [],
  };
}

function bestColor(hand: number[]): Color {
  const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const card of hand) {
    const { color } = cardOf(card);
    if (color) counts[color] += 1;
  }
  return COLORS.reduce((best, color) => (counts[color] > counts[best] ? color : best));
}

/** A quick sensible move, used for every player while playing a deal to the end. */
export function quickAction(game: Game, rng: Rng): TurnAction {
  const seat = game.turn;
  if (game.duel) {
    const moves = legalMoves(game.duel.kind, game.duel.board);
    return { type: "move", cell: moves[Math.floor(rng() * moves.length)] };
  }
  const hand = game.hands[seat];
  const color = bestColor(hand);
  if (game.roulette === "choose") return { type: "roulette", color };

  const smallest = game.hands.reduce(
    (min, other, i) => (i === seat || game.gone[i] ? min : Math.min(min, other.length)),
    Infinity,
  );
  const danger = smallest <= 2;

  let best: number | null = null;
  let bestScore = -Infinity;
  for (const card of hand) {
    if (!canPlay(game, card)) continue;
    const face = cardOf(card);
    const trade = face.value === "shuffle" || face.value === "swap";
    const attack = !trade && !/^\d$/.test(face.value) && face.value !== "wild";
    const score =
      (face.color === null ? -4 : 0) +
      (face.color === color ? 2 : 0) +
      (attack ? (danger ? 8 : 1) : 0) +
      (trade ? (hand.length > smallest + 1 ? 8 : -8) : 0) +
      rng();
    if (score > bestScore) {
      best = card;
      bestScore = score;
    }
  }
  if (best === null) return { type: game.drawn === null ? "draw" : "pass" };

  // Put the whole set down, ending on the color this hand holds most of.
  const mates = setMates(game.rules, hand, best);
  const last = mates.findIndex((id) => cardOf(id).color === color);
  if (last !== -1) mates.push(...mates.splice(last, 1));
  const targets = targetsFor({ rules: game.rules, gone: game.gone, hand, seat }, best, mates.length + 1);
  const target = targets.find((i) => game.hands[i].length === smallest);
  return { type: "play", card: best, then: mates, color: needsColor(best) ? color : undefined, target };
}

function playOut(game: Game, seat: number, rng: Rng): number {
  for (let i = 0; i < MAX_PLAYOUT_TURNS && game.winner === null; i += 1) {
    if (game.duel) endDuel(game, rng() < 0.5 ? 0 : 1, rng, USUAL_PENALTY);
    else applyAction(game, game.turn, quickAction(game, rng), rng);
  }
  if (game.winner === null) return 0.5;
  return game.winner === seat ? 1 : 0;
}

type Limits = { ms: number; playouts: number; rng: Rng };

/** Tries options again and again, the better ones more often, and returns the most tried one. */
function search<Option>(options: Option[], limits: Limits, simulate: (option: Option) => number): Option {
  const arms = options.map((option) => ({ option, plays: 0, wins: 0 }));
  const deadline = performance.now() + limits.ms;
  for (let total = 0; total < limits.playouts && performance.now() < deadline; total += 1) {
    let arm = arms[0];
    let bestBound = -Infinity;
    for (const candidate of arms) {
      const bound =
        candidate.plays === 0
          ? Infinity
          : candidate.wins / candidate.plays +
            EXPLORATION * Math.sqrt(Math.log(total) / candidate.plays);
      if (bound > bestBound) {
        arm = candidate;
        bestBound = bound;
      }
    }
    arm.plays += 1;
    arm.wins += simulate(arm.option);
  }
  return arms.reduce((best, arm) => (arm.plays > best.plays ? arm : best)).option;
}

/** A move that wins at once. */
function winningMove(kind: GameCard, board: Board, moves: number[]): number | undefined {
  return moves.find((move) => {
    const next = copyBoard(board);
    playMove(kind, next, move);
    return next.result === board.mover;
  });
}

/** Cells next to a stone. Anywhere else is a wasted move in Five in a Row. */
function nearStones({ cells }: Board, moves: number[]): number[] {
  const near = moves.filter((move) =>
    cells.some(
      (owner, cell) =>
        owner !== null &&
        Math.abs((cell % GOMOKU_SIZE) - (move % GOMOKU_SIZE)) <= 1 &&
        Math.abs(Math.floor(cell / GOMOKU_SIZE) - Math.floor(move / GOMOKU_SIZE)) <= 1,
    ),
  );
  return near.length > 0 ? near : [Math.floor(cells.length / 2)];
}

/** Picks a minigame move: win, else block, else whatever wins most random games. */
export function chooseMove({ kind, board }: Pick<Duel, "kind" | "board">, limits: Limits): number {
  const { rng } = limits;
  const moves = legalMoves(kind, board);
  if (kind === "rps") return moves[Math.floor(rng() * moves.length)];
  const win = winningMove(kind, board, moves);
  if (win !== undefined) return win;
  if (kind === "connect4" || kind === "gomoku") {
    const threat = winningMove(kind, { ...board, mover: board.mover === 0 ? 1 : 0 }, moves);
    if (threat !== undefined) return threat;
  }
  return search(kind === "gomoku" ? nearStones(board, moves) : moves, limits, (move) => {
    const next = copyBoard(board);
    playMove(kind, next, move);
    while (next.result === null) {
      const replies = legalMoves(kind, next);
      playMove(kind, next, replies[Math.floor(rng() * replies.length)]);
    }
    return next.result === "tie" ? 0.5 : Number(next.result === board.mover);
  });
}

/** A bot doubles only to match its opponent, half of the time, and bets one card on anyone. */
export function introAction(view: View, rng: Rng = Math.random): IntroAction {
  const { seats, double } = view.duel!;
  const side = seats.indexOf(view.seat);
  if (side !== -1) return { type: "ready", double: double[1 - side] === true && rng() < 0.5 };
  return { type: "bet", on: seats[Math.floor(rng() * 2)], count: 1 };
}

/**
 * Picks the move that wins most often across many plausible deals.
 * It takes a View, so it can never use cards a player could not see.
 */
export function chooseAction(
  view: View,
  { ms = 300, playouts = Infinity, rng = Math.random as Rng } = {},
): TurnAction {
  const limits = { ms, playouts, rng };
  if (view.duel) return { type: "move", cell: chooseMove(view.duel, limits) };
  const actions = turnActions(view);
  if (actions.length === 1) return actions[0];
  return search(actions, limits, (action) => {
    const game = dealUnseen(view, rng);
    applyAction(game, view.seat, action, rng);
    return playOut(game, view.seat, rng);
  });
}

const SEARCH_ELO = 1200;
/** The server shares one thread with the whole site, so a bot there may not think for long. */
const SERVER_THINK_MS = 25;

/** A move at roughly the strength of a player with this rating. */
export function botAction(view: View, elo: number, rng: Rng = Math.random): TurnAction {
  if (rng() < (SEARCH_ELO - elo) / SEARCH_ELO) {
    const actions = turnActions(view);
    return actions[Math.floor(rng() * actions.length)];
  }
  if (view.duel) return chooseAction(view, { ms: SERVER_THINK_MS, playouts: elo / 2, rng });
  if (elo < SEARCH_ELO) return quickAction(dealUnseen(view, rng), rng);
  return chooseAction(view, { ms: SERVER_THINK_MS, playouts: (elo - 1000) / 5, rng });
}
