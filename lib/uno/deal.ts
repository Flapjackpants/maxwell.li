import { isNewRound } from "./cues.ts";
import type { GameEvent, HandChange, View } from "./engine.ts";
import { isParty } from "./minigames.ts";

/** One card on its way from the deck to a seat. `card` is null when the viewer may not see it. */
export type Arrival = { seat: number; card: number | null };

/** What a minigame did to every hand. Starts at the event that ended it. */
export function minigameChanges([end, ...rest]: GameEvent[]): HandChange[] {
  if (end?.type !== "duelEnd") return [];
  const changes: HandChange[] = [];
  for (const event of rest) {
    if (event.type === "bets" || event.type === "places") {
      changes.push(...event.changes);
    } else {
      // The loser of a minigame for two draws right after the bets. Any later draw belongs to the next turn.
      if (event.type === "draw" && end.winner !== null && !isParty(end.duel.kind)) {
        changes.push({ seat: event.seat, change: event.count });
      }
      break;
    }
  }
  return changes;
}

/** The cards to deal one by one between two views, lap by lap around the table, or null when there are none. */
export function dealFor(
  prev: Pick<View, "eventCount" | "winner"> | null,
  view: View,
): { arrivals: Arrival[]; fresh: boolean } | null {
  const fresh = isNewRound(prev, view);
  const count = prev && !fresh ? view.eventCount - prev.eventCount : 0;
  if (view.winner !== null || (!fresh && count <= 0)) return null;

  let sizes = view.counts;
  let first = view.turn;
  if (!fresh) {
    const events = view.log.slice(-count);
    const at = events.findLastIndex((event) => event.type === "shuffle" || event.type === "duelEnd");
    if (at === -1) return null;
    first = events[at].seat + view.direction;
    if (events[at].type === "duelEnd") {
      sizes = view.counts.map(() => 0);
      for (const { seat, change } of minigameChanges(events.slice(at))) sizes[seat] = Math.max(0, change);
    }
  }

  const seats = view.counts.length;
  const order = view.counts.map((_, i) => (first + view.direction * i + seats * 2) % seats);
  const arrivals: Arrival[] = [];
  for (let lap = 0; lap < Math.max(...sizes); lap += 1) {
    for (const seat of order) {
      if (lap >= sizes[seat]) continue;
      // New cards are at the end of a hand.
      const card = seat === view.seat ? view.hand[view.hand.length - sizes[seat] + lap] : null;
      arrivals.push({ seat, card: card ?? null });
    }
  }
  return arrivals.length > 0 ? { arrivals, fresh } : null;
}
