"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { sampleOdds } from "@/lib/uno/bot";
import type { View } from "@/lib/uno/engine";
import { GAME_NAMES } from "./CardFace";
import { playerColor } from "./PlayerName";
import styles from "./uno.module.css";

const SAMPLES = 600;
/** Fewer endings than this say too little to show. */
const MIN_SAMPLES = 60;
/** Work in short slices keeps the page smooth. */
const SLICE_MS = 8;
const PAUSE_MS = 24;
/** A smaller share leaves no room for its number. */
const MIN_LABEL = 0.06;

/** Changes with every move, unlike the view itself, which is new every second. */
function positionOf({ eventCount, deckCount, turn, duel }: View): string {
  return [eventCount, deckCount, turn, duel?.board.moves].join();
}

/** The chance of each seat to win the round, or the minigame while one runs, for people who only watch. */
export function Odds({
  view,
  nameOf,
  colorOf,
}: {
  view: View;
  nameOf: (seat: number) => string;
  colorOf: (seat: number) => number;
}) {
  const [position, setPosition] = useState(view);
  if (positionOf(position) !== positionOf(view)) setPosition(view);
  const [odds, setOdds] = useState<{ title: string; shares: { seat: number; share: number }[] } | null>(null);

  useEffect(() => {
    const { duel } = position;
    const title = duel ? `${GAME_NAMES[duel.kind]} win chance` : "Win chance";
    const seats = duel ? duel.seats : position.counts.map((_, seat) => seat);
    const totals = seats.map(() => 0);
    let samples = 0;
    let timer: ReturnType<typeof setTimeout>;
    function work() {
      const end = performance.now() + SLICE_MS;
      while (samples < SAMPLES && performance.now() < end) {
        sampleOdds(position).forEach((share, i) => (totals[i] += share));
        samples += 1;
      }
      if (samples >= MIN_SAMPLES) {
        const shares = seats.map((seat, i) => ({ seat, share: totals[i] / samples }));
        // The first side sits below the board, as in the list of clocks.
        if (duel) shares.push(shares.shift()!);
        setOdds({ title, shares });
      }
      if (samples < SAMPLES) timer = setTimeout(work, PAUSE_MS);
    }
    timer = setTimeout(work);
    return () => clearTimeout(timer);
  }, [position]);

  // Empty until the first odds are in, so the table does not move over later.
  const players = odds?.shares.filter(({ seat }) => !view.gone[seat]);
  return (
    <ul className={styles.odds} aria-label={odds?.title ?? "Win chance"}>
      {players?.map(({ seat, share }) => (
        <li key={seat} style={{ flexGrow: share, "--player": playerColor(colorOf(seat)) } as CSSProperties} data-small={share < MIN_LABEL}>
          <b>{Math.round(share * 100)}%</b>
          <span>{nameOf(seat)}</span>
        </li>
      ))}
    </ul>
  );
}
