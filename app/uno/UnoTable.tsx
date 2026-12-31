"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ArrowLeftRight } from "lucide-react";
import { MotionConfig, motion, useAnimate, useReducedMotion } from "framer-motion";
import {
  canPlay,
  canReachOne,
  CARDS,
  COLORS,
  setMates,
  swapTargets,
  type Action,
  type Color,
  type GameEvent,
  type View,
} from "@/lib/uno/engine";
import { CardBack, CardFace, cardName, COLOR_NAMES } from "./CardFace";
import styles from "./uno.module.css";

export type TablePlayer = { name: string; wins: number; away?: boolean };

const PILE_SIZE = 4;
const MAX_BACKS = 7;
const SPRING = { type: "spring", stiffness: 420, damping: 26 } as const;

/** Groups the hand by color, then by value. Card ids already follow that order. */
function sortHand(hand: number[]): number[] {
  return [...hand].sort((a, b) => a - b);
}

/** Big pop-up word for the moments that deserve one. */
function shoutFor(event: GameEvent | undefined): string | null {
  switch (event?.type) {
    case "draw":
      return event.count > 1 ? `+${event.count}` : null;
    case "uno":
      return "UNO!";
    case "caught":
      return "Caught! +2";
    case "swap":
      return "Swap!";
    case "rotate":
      return "Rotate!";
    case "play": {
      if (event.cards.length > 1) return `Set x${event.cards.length}!`;
      const { value } = CARDS[event.cards[0]];
      if (value === "skip") return "Skip!";
      if (value === "reverse") return "Reverse!";
      if (value === "draw2") return "+2";
      if (value === "wild4") return "+4";
      return null;
    }
    default:
      return null;
  }
}

export function UnoTable({
  view,
  players,
  busy,
  error,
  onAction,
  onTint,
  children,
}: {
  view: View;
  players: TablePlayer[];
  busy: boolean;
  error: string | null;
  onAction: (action: Action) => void;
  /** Reports the current color, for the background. */
  onTint: (color: Color | null) => void;
  /** Shown once the round is over. */
  children: React.ReactNode;
}) {
  /** Cards waiting for a choice, in the order they will land. */
  const [picks, setPicks] = useState<number[]>([]);
  /** False while a set is still being put together. */
  const [ready, setReady] = useState(false);
  const [table, animate] = useAnimate<HTMLDivElement>();
  const reducedMotion = useReducedMotion();
  const over = view.winner !== null;

  // The page may still be scrolled down from the lobby or a long hand.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [over]);

  useEffect(() => {
    onTint(view.color);
    return () => onTint(null);
  }, [view.color, onTint]);

  const lastEvent = view.log[view.log.length - 1];
  const shout = shoutFor(lastEvent);
  // Changes with every move, so the same word can pop twice in a row.
  const moment = `${view.deckCount}-${view.discard.length}-${JSON.stringify(lastEvent)}`;

  useEffect(() => {
    if (shout && !reducedMotion) {
      animate(table.current, { x: [0, -9, 8, -5, 3, 0] }, { duration: 0.35 });
    }
  }, [moment, shout, reducedMotion, animate, table]);

  const myTurn = !over && view.turn === view.seat;
  const playable = (card: number) => myTurn && canPlay(view, card);
  // Picks from before the table changed no longer count.
  const choosing =
    picks.some(playable) && picks.every((card) => view.hand.includes(card)) ? picks : [];
  const building = choosing.length > 0 && !ready;
  const targets = choosing.length > 0 ? swapTargets(view, choosing[0], choosing.length) : [];
  const canJoin = (card: number) =>
    building && (choosing.includes(card) || setMates(view.rules, view.hand, choosing[0]).includes(card));

  const nameOf = (seat: number) => (seat === view.seat ? "You" : players[seat].name);
  const opponents = players
    .map((_, i) => (view.seat + i) % players.length)
    .filter((seat) => seat !== view.seat && !view.gone[seat]);

  function submit(cards: number[], extra: { color?: Color; target?: number } = {}) {
    const [card, ...then] = cards;
    onAction({ type: "play", card, then, ...extra });
    setPicks([]);
  }

  /** Plays the cards, or asks for the color or player they still need. */
  function play(cards: number[]) {
    if (CARDS[cards[0]].color === null || swapTargets(view, cards[0], cards.length).length > 1) {
      setPicks(cards);
      setReady(true);
    } else {
      submit(cards);
    }
  }

  function tapCard(card: number) {
    if (canJoin(card)) {
      setPicks(choosing.includes(card) ? choosing.filter((id) => id !== card) : [...choosing, card]);
    } else if (setMates(view.rules, view.hand, card).length > 0) {
      setPicks([card]);
      setReady(false);
    } else {
      play([card]);
    }
  }

  function moveEarlier(index: number) {
    const next = [...choosing];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    setPicks(next);
  }

  function describe(event: GameEvent): string {
    const who = nameOf(event.seat);
    switch (event.type) {
      case "play":
        return `${who} played ${event.cards.map(cardName).join(", ")}${CARDS[event.cards[0]].color ? "" : ` and chose ${COLOR_NAMES[event.color]}`}`;
      case "draw":
        return `${who} drew ${event.count === 1 ? "a card" : `${event.count} cards`}`;
      case "pass":
        return `${who} kept the card`;
      case "uno":
        return `${who} called UNO!`;
      case "caught":
        return `${nameOf(event.by)} caught ${event.seat === view.seat ? "you" : who}: 2 more cards`;
      case "swap":
        return `${who} swapped hands with ${event.target === view.seat ? "you" : nameOf(event.target)}`;
      case "rotate":
        return "Every hand moved along";
      case "left":
        return `${who} left`;
    }
  }

  let status = `${nameOf(view.turn)}’s turn`;
  if (view.winner !== null) status = view.winner === view.seat ? "You win!" : `${nameOf(view.winner)} wins!`;
  else if (myTurn && view.pending > 0) status = `Answer it, or draw ${view.pending}`;
  else if (myTurn && view.drawn !== null) status = `You drew ${cardName(view.drawn)}. Play it?`;
  else if (myTurn) status = "Your turn";

  const top = view.discard[view.discard.length - 1];
  const pile = view.discard.slice(-PILE_SIZE);
  const hand = sortHand(view.hand);
  const lastPlay = view.log.findLast((event) => event.type === "play");
  const iPlayedTop = lastPlay?.seat === view.seat;
  const canCall =
    !over && (view.exposed === view.seat ||
      (myTurn && view.called !== view.seat && canReachOne(view, view.hand)));
  const canCatch = !over && view.exposed !== null && view.exposed !== view.seat;
  const drawOrKeep = () => onAction({ type: view.drawn === null ? "draw" : "pass" });

  const unoButton = (
    <button
      type="button"
      className={styles.btn}
      data-tone="orange"
      data-hot={canCall}
      disabled={busy || !canCall}
      onClick={() => onAction({ type: "uno" })}
    >
      {view.called === view.seat ? "Called" : "UNO!"}
    </button>
  );

  return (
    <MotionConfig reducedMotion="user" transition={SPRING}>
      <div className={styles.table} ref={table}>
        <aside className={styles.side}>
          <p className={styles.status} role="status" data-turn={myTurn} data-over={over}>
            <span key={status}>{status}</span>
          </p>
          <dl className={styles.facts}>
            <div data-color={view.color}>
              <dt>Color</dt>
              <dd key={view.color}>{COLOR_NAMES[view.color]}</dd>
            </div>
            <div data-hot={view.pending > 0}>
              <dt>Penalty</dt>
              <dd key={view.pending}>{view.pending > 0 ? `+${view.pending}` : "0"}</dd>
            </div>
            <div>
              <dt>Order</dt>
              <dd key={view.direction} aria-label={view.direction === 1 ? "Forward" : "Reversed"}>
                {view.direction === 1 ? "→" : "←"}
              </dd>
            </div>
          </dl>
          <ol className={styles.log} aria-label="Recent moves">
            {view.log.slice(-4).map((event, i) => <li key={i}>{describe(event)}</li>)}
          </ol>
        </aside>

        <div className={styles.felt}>
          <ul className={styles.opponents} aria-label="Other players">
            {opponents.map((seat) => (
              <li key={seat} data-turn={!over && view.turn === seat}>
                <span className={styles.backs}>
                  {Array.from({ length: Math.min(view.counts[seat], MAX_BACKS) }, (_, i) => <CardBack key={i} />)}
                </span>
                <strong>{players[seat].name}</strong>
                <span>
                  <b key={view.counts[seat]}>{view.counts[seat]}</b> {view.counts[seat] === 1 ? "card" : "cards"}
                  {" · "}{players[seat].wins} {players[seat].wins === 1 ? "win" : "wins"}
                  {players[seat].away && " · away"}
                </span>
              </li>
            ))}
          </ul>

          <div className={styles.center}>
            <button
              type="button"
              className={styles.deck}
              aria-label={`Draw from the deck, ${view.deckCount} cards left`}
              disabled={busy || !myTurn || view.drawn !== null}
              onClick={drawOrKeep}
            >
              <CardBack />
              <span aria-hidden="true">{view.deckCount}</span>
            </button>
            <div className={styles.pile} role="img" aria-label={`Top card: ${cardName(top)}`}>
              {pile.map((card) => (
                <motion.div
                  key={card}
                  layoutId={`card-${card}`}
                  initial={iPlayedTop ? false : { y: -220, scale: 1.5, rotate: -40 }}
                  animate={{ y: 0, scale: 1, rotate: ((card * 47) % 25) - 12 }}
                >
                  <CardFace card={card} />
                </motion.div>
              ))}
            </div>
            {shout && <p key={moment} className={styles.shout} aria-hidden="true">{shout}</p>}
          </div>

          {over ? (
            <section className={`${styles.panel} ${styles.result}`}>{children}</section>
          ) : (
            <>
              <ul className={styles.hand} aria-label={`Your hand, ${hand.length} cards`} data-turn={myTurn}>
                {hand.map((card, i) => {
                  const offset = hand.length > 1 ? (i / (hand.length - 1)) * 2 - 1 : 0;
                  return (
                    <li key={card} style={{ "--offset": offset, "--i": i } as CSSProperties}>
                      <motion.div
                        layoutId={`card-${card}`}
                        initial={{ y: -160, scale: 0.6, opacity: 0 }}
                        animate={{ y: 0, scale: 1, opacity: 1 }}
                      >
                        <button
                          type="button"
                          className={styles.card}
                          aria-label={cardName(card)}
                          aria-pressed={choosing.includes(card) ? true : undefined}
                          disabled={busy || (!playable(card) && !canJoin(card))}
                          onClick={() => tapCard(card)}
                        >
                          <CardFace card={card} />
                        </button>
                      </motion.div>
                    </li>
                  );
                })}
              </ul>

              <div className={styles.bar}>
                {error && <p role="alert" className={styles.error}>{error}</p>}
                {building && (
                  <div role="group" aria-label="Your set">
                    <p className={styles.hint} data-valid={playable(choosing[0])}>
                      {playable(choosing[0])
                        ? "Tap more cards of this number. The last one sets the color."
                        : "The first card must match the pile. Move one that does to the front."}
                    </p>
                    <ol className={styles.tray}>
                      {choosing.map((card, i) => (
                        <motion.li key={card} layout>
                          {i > 0 && (
                            <button type="button" aria-label={`Move ${cardName(card)} earlier`} onClick={() => moveEarlier(i)}>
                              <ArrowLeftRight aria-hidden="true" />
                            </button>
                          )}
                          <span role="img" aria-label={cardName(card)}><CardFace card={card} /></span>
                        </motion.li>
                      ))}
                    </ol>
                    <div className={styles.choices}>
                      <button
                        type="button"
                        className={styles.btn}
                        data-tone="orange"
                        disabled={busy || !playable(choosing[0])}
                        onClick={() => play(choosing)}
                      >
                        Play {choosing.length}
                      </button>
                      <button type="button" className={styles.btn} onClick={() => setPicks([])}>Cancel</button>
                      {!view.rules.automatic && canCall && unoButton}
                    </div>
                  </div>
                )}
                {choosing.length === 0 && (
                  <div className={styles.actions} data-automatic={view.rules.automatic}>
                    <button type="button" className={styles.btn} data-tone="blue" disabled={busy || !myTurn} onClick={drawOrKeep}>
                      {view.drawn !== null ? "Keep" : myTurn && view.pending > 0 ? `Draw ${view.pending}` : "Draw"}
                    </button>
                    {!view.rules.automatic && (
                      <>
                        {unoButton}
                        <button
                          type="button"
                          className={styles.btn}
                          data-tone="red"
                          data-hot={canCatch}
                          disabled={busy || !canCatch}
                          onClick={() => onAction({ type: "catch" })}
                        >
                          Catch
                        </button>
                      </>
                    )}
                  </div>
                )}
                {choosing.length > 0 && ready && (
                  <div role="group" aria-label={targets.length > 0 ? "Swap hands with" : "Pick a color"}>
                    <p>{targets.length > 0 ? "Swap hands with" : "Pick a color"}</p>
                    <div className={styles.choices}>
                      {targets.length > 0
                        ? targets.map((seat) => (
                            <button key={seat} type="button" className={styles.btn} data-tone="blue" onClick={() => submit(choosing, { target: seat })}>
                              {players[seat].name} ({view.counts[seat]})
                            </button>
                          ))
                        : COLORS.map((color) => (
                            <button key={color} type="button" className={styles.btn} data-color={color} onClick={() => submit(choosing, { color })}>
                              {COLOR_NAMES[color]}
                            </button>
                          ))}
                      <button type="button" className={styles.btn} onClick={() => setPicks([])}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </MotionConfig>
  );
}
