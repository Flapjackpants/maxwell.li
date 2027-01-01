import { cardOf, type GameEvent, type View } from "./engine.ts";

/** Every sound effect of the game. */
export type Cue =
  | "deal" | "slap" | "draw" | "tap" | "turn" | "tick" | "win" | "lose" | "chat" | "join"
  | "skip" | "reverse" | "wild" | "draw2" | "wild4" | "wild6" | "wild10"
  | Exclude<GameEvent["type"], "play" | "draw" | "bets" | "places">;

/** A longer run of one sound says nothing more. */
const MAX_RUN = 12;
/** After a gap, such as a phone waking up, only the latest events are heard. */
const MAX_EVENTS = 6;

function run(cue: Cue, count: number): Cue[] {
  return Array.from({ length: Math.max(0, Math.min(count, MAX_RUN)) }, () => cue);
}

/** One slap for each card that lands, then an accent for special cards. */
export function cardCues(cards: number[]): Cue[] {
  const slaps = run("slap", cards.length);
  const { value } = cardOf(cards[0]);
  switch (value) {
    case "skip":
    case "reverse":
    case "draw2":
    case "wild":
    case "wild4":
    case "wild6":
    case "wild10":
      return [...slaps, value];
    case "skipAll":
      return [...slaps, "skip"];
    case "shuffle":
    case "swap":
    case "roulette":
      return [...slaps, "wild"];
    default:
      return slaps;
  }
}

/** Whether a round just started, or started before the viewer came and nobody has played a card yet. */
export function isNewRound(prev: Pick<View, "eventCount" | "winner"> | null, next: View): boolean {
  return prev
    ? next.eventCount < prev.eventCount || (prev.winner !== null && next.winner === null)
    : next.discard.length === 1;
}

/** The sounds for everything that happened between two views, in order. What the viewer does by tapping, playing a card or calling UNO, sounds on tap instead. */
export function cuesFor(prev: View | null, next: View): Cue[] {
  const { seat } = next;
  const fresh = isNewRound(prev, next);
  if (!prev && !fresh) return [];
  const old = fresh ? null : prev;
  const cues: Cue[] = fresh ? ["deal"] : [];

  // Penalty cards the viewer already heard, one by one, before the log gets them all at once.
  let heard = old?.turn === seat ? old.paid : 0;
  const count = next.eventCount - (old?.eventCount ?? 0);
  for (const event of count > 0 ? next.log.slice(-Math.min(count, MAX_EVENTS)) : []) {
    if (event.type === "play") {
      if (event.seat !== seat) cues.push(...cardCues(event.cards));
    } else if (event.type === "draw") {
      cues.push(...run("draw", event.count - (event.seat === seat ? heard : 0)));
      if (event.seat === seat) heard = 0;
    } else if (event.type === "bets" || event.type === "places") {
      cues.push(...run("draw", event.changes.find((change) => change.seat === seat)?.change ?? 0));
    } else if (event.type !== "uno" || event.seat !== seat || next.rules.automatic) {
      cues.push(event.type);
    }
  }
  if (next.turn === seat) cues.push(...run("draw", next.paid - heard));

  const inMinigame = old?.duel != null && next.duel !== null;
  if (inMinigame && old.turn !== seat && next.duel!.board.moves > old.duel!.board.moves) cues.push("tap");

  if (next.winner !== null) {
    if (!old || old.winner === null) cues.push(seat === -1 || next.winner === seat ? "win" : "lose");
  } else if (next.turn === seat && old?.turn !== seat && !inMinigame) {
    cues.push("turn");
  }
  return cues;
}
