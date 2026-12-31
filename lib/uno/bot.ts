import {
  applyAction,
  canPlay,
  CARDS,
  COLORS,
  setMates,
  shuffle,
  turnActions,
  type Color,
  type Game,
  type Rng,
  type TurnAction,
  type View,
} from "./engine.ts";

const MAX_PLAYOUT_TURNS = 400;
const EXPLORATION = 0.7;
/** People may draw with a playable card in hand, so the inference is not certain. */
const TRUST_INFERENCE = 0.9;

/** Deals the cards the viewer cannot see into one plausible full game. */
function dealUnseen(view: View, rng: Rng): Game {
  const seen = new Set([...view.hand, ...view.discard, ...view.revealed.flat()]);
  const unseen = shuffle(
    CARDS.map((_, id) => id).filter((id) => !seen.has(id)),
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
          const { color, value } = CARDS[id];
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
    hands,
    deck: unseen,
    discard: [...view.discard],
    color: view.color,
    turn: view.turn,
    direction: view.direction,
    pending: view.pending,
    pendingKind: view.pendingKind,
    drawn: view.drawn,
    called: null,
    exposed: null,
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
    const { color } = CARDS[card];
    if (color) counts[color] += 1;
  }
  return COLORS.reduce((best, color) => (counts[color] > counts[best] ? color : best));
}

/** A quick sensible move, used for every player while playing a deal to the end. */
export function quickAction(game: Game, rng: Rng): TurnAction {
  const seat = game.turn;
  const hand = game.hands[seat];
  const color = bestColor(hand);
  const danger = game.hands.some(
    (other, i) => i !== seat && !game.gone[i] && other.length <= 2,
  );

  let best: number | null = null;
  let bestScore = -Infinity;
  for (const card of hand) {
    if (!canPlay(game, card)) continue;
    const face = CARDS[card];
    const attack = !/^\d$/.test(face.value) && face.value !== "wild";
    const score =
      (face.color === null ? -4 : 0) +
      (face.color === color ? 2 : 0) +
      (attack ? (danger ? 8 : 1) : 0) +
      rng();
    if (score > bestScore) {
      best = card;
      bestScore = score;
    }
  }
  if (best === null) return { type: game.drawn === null ? "draw" : "pass" };

  let target: number | undefined;
  if (game.rules.sevenZero && CARDS[best].value === "7") {
    game.hands.forEach((other, i) => {
      if (i === seat || game.gone[i]) return;
      if (target === undefined || other.length < game.hands[target].length) target = i;
    });
  }
  // Put the whole set down, ending on the color this hand holds most of.
  const mates = setMates(game.rules, hand, best);
  const last = mates.findIndex((id) => CARDS[id].color === color);
  if (last !== -1) mates.push(...mates.splice(last, 1));
  return { type: "play", card: best, then: mates, color, target };
}

function playOut(game: Game, seat: number, rng: Rng): number {
  for (let i = 0; i < MAX_PLAYOUT_TURNS && game.winner === null; i += 1) {
    applyAction(game, game.turn, quickAction(game, rng), rng);
  }
  if (game.winner === null) return 0.5;
  return game.winner === seat ? 1 : 0;
}

/**
 * Picks the move that wins most often across many plausible deals.
 * It takes a View, so it can never use cards a player could not see.
 */
export function chooseAction(
  view: View,
  { ms = 300, playouts = Infinity, rng = Math.random as Rng } = {},
): TurnAction {
  const arms = turnActions(view).map((action) => ({ action, plays: 0, wins: 0 }));
  if (arms.length === 1) return arms[0].action;

  const deadline = performance.now() + ms;
  for (let total = 0; total < playouts && performance.now() < deadline; total += 1) {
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
    const game = dealUnseen(view, rng);
    applyAction(game, view.seat, arm.action, rng);
    arm.plays += 1;
    arm.wins += playOut(game, view.seat, rng);
  }
  return arms.reduce((best, arm) => (arm.plays > best.plays ? arm : best)).action;
}
