"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowLeftRight } from "lucide-react";
import { MotionConfig, motion, useAnimate, useReducedMotion } from "framer-motion";
import {
  canPlay,
  canReachOne,
  cardOf,
  CARDS,
  COLORS,
  needsColor,
  setMates,
  swapTargets,
  type Action,
  type Color,
  type GameEvent,
  type View,
} from "@/lib/uno/engine";
import { useMediaQuery } from "@/app/components/ScrollScene";
import { CardBack, CardFace, cardName, COLOR_NAMES } from "./CardFace";
import styles from "./uno.module.css";

export type TablePlayer = { name: string; wins: number; away?: boolean; bot?: boolean };

const PILE_SIZE = 4;
/** Backs in a small tile. A fan shows many more, squeezed together. */
const MAX_BACKS = 7;
const MAX_FAN = 25;
/** How many opponents still fit when each one holds a full fan of cards. */
const FANS_ON_PHONE = 2;
const FANS_ON_DESKTOP = 5;
/** Past this many, a tile is only a name and a number. */
const MAX_TILES = 9;
const FLIGHT_MS = 420;
const SPRING = { type: "spring", stiffness: 420, damping: 26 } as const;

const VALUES = [...new Set(CARDS.map((card) => card.value))];

/** Groups the hand by color, or by number while numbers can be played together. */
function sortHand(hand: number[], byNumber: boolean): number[] {
  const face = (card: number) => card % CARDS.length;
  const rank = (card: number) => (byNumber ? VALUES.indexOf(cardOf(card).value) : 0);
  return [...hand].sort((a, b) => rank(a) - rank(b) || face(a) - face(b) || a - b);
}

/** Draws come one card at a time, so a run of them reads as one move. */
function mergeDraws(log: GameEvent[]): GameEvent[] {
  const merged: GameEvent[] = [];
  for (const event of log) {
    const last = merged[merged.length - 1];
    if (event.type === "draw" && last?.type === "draw" && last.seat === event.seat) {
      merged[merged.length - 1] = { ...last, count: last.count + event.count };
    } else {
      merged.push(event);
    }
  }
  return merged;
}

/** Sends a card back from the deck to the seat of everyone else who just drew. */
function useFlights(table: React.RefObject<HTMLDivElement | null>, view: View, skip: boolean) {
  const air = useRef<HTMLDivElement>(null);
  const seen = useRef(view.eventCount);

  useEffect(() => {
    const count = view.eventCount - seen.current;
    seen.current = view.eventCount;
    const deck = table.current?.querySelector("[data-deck]");
    if (count <= 0 || skip || !deck || !air.current) return;
    const origin = air.current.getBoundingClientRect();
    const from = deck.getBoundingClientRect();
    let order = 0;
    for (const event of view.log.slice(-count)) {
      const cards = event.type === "draw" ? event.count : event.type === "caught" ? 2 : 0;
      const seat = table.current?.querySelector(`[data-seat="${event.seat}"]`);
      if (!seat || event.seat === view.seat) continue;
      const to = seat.getBoundingClientRect();
      for (let i = 0; i < cards; i += 1) {
        const card = document.createElement("span");
        card.className = styles.back;
        air.current.append(card);
        const x = from.left - origin.left;
        const y = from.top - origin.top;
        const endX = to.left + to.width / 2 - from.width / 2 - origin.left;
        const endY = to.top + to.height / 2 - from.height / 2 - origin.top;
        card
          .animate(
            [
              { transform: `translate(${x}px, ${y}px)`, opacity: 1 },
              { transform: `translate(${endX}px, ${endY}px) rotate(180deg) scale(0.5)`, opacity: 1 },
            ],
            { duration: FLIGHT_MS, delay: order * 130, easing: "ease-in-out", fill: "backwards" },
          )
          .finished.catch(() => {})
          .then(() => card.remove());
        order += 1;
      }
    }
  }, [table, view, skip]);

  return air;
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
    case "cancel":
      return "Cancelled!";
    case "swap":
      return "Swap!";
    case "rotate":
      return "Rotate!";
    case "shuffle":
      return "Shuffle!";
    case "dump":
      return "Dump!";
    case "roulette":
      return "Roulette!";
    case "play": {
      if (event.cards.length > 1) return `Set x${event.cards.length}!`;
      const { value } = cardOf(event.cards[0]);
      if (value === "skip") return "Skip!";
      if (value === "reverse") return "Reverse!";
      if (value === "draw2") return "+2";
      if (value === "wild4") return "+4";
      if (value === "wild6") return "+6";
      if (value === "wild10") return "+10";
      if (value === "skipAll") return "Skip all!";
      return null;
    }
    default:
      return null;
  }
}

export function UnoTable({
  view,
  players,
  turnSecondsLeft = null,
  busy,
  error,
  onAction,
  onTint,
  children,
}: {
  view: View;
  players: TablePlayer[];
  turnSecondsLeft?: number | null;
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
  /** The color already picked for a card that still needs a player to swap with. */
  const [pickedColor, setPickedColor] = useState<Color | null>(null);
  const [table, animate] = useAnimate<HTMLDivElement>();
  const reducedMotion = useReducedMotion();
  const air = useFlights(table, view, reducedMotion === true);
  const wide = useMediaQuery("(min-width: 900px)");
  const over = view.winner !== null;

  // The page may still be scrolled down from the lobby or a long hand.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [over]);

  useEffect(() => {
    onTint(view.color);
    return () => onTint(null);
  }, [view.color, onTint]);

  // A crowd scrolls on its own, so keep whoever is playing in sight.
  useEffect(() => {
    const seat = table.current?.querySelector<HTMLElement>(`[data-seat="${view.turn}"]`);
    const list = seat?.parentElement;
    if (seat && list) list.scrollTo({ top: seat.offsetTop - (list.clientHeight - seat.offsetHeight) / 2 });
  }, [table, view.turn]);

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
  const spinning = myTurn && view.roulette === "choose";
  const askColor = choosing.length > 0 && needsColor(choosing[0]) && pickedColor === null;
  const targets = choosing.length > 0 ? swapTargets(view, choosing[0], choosing.length) : [];
  const canJoin = (card: number) =>
    building && (choosing.includes(card) || setMates(view.rules, view.hand, choosing[0]).includes(card));

  const nameOf = (seat: number) => (seat === view.seat ? "You" : players[seat].name);
  const opponents = players
    .map((_, i) => (Math.max(0, view.seat) + i) % players.length)
    .filter((seat) => seat !== view.seat && !view.gone[seat]);
  const layout =
    opponents.length <= (wide ? FANS_ON_DESKTOP : FANS_ON_PHONE)
      ? "fans"
      : opponents.length <= MAX_TILES ? "tiles" : "names";

  function submit(cards: number[], extra: { color?: Color; target?: number } = {}) {
    const [card, ...then] = cards;
    onAction({ type: "play", card, then, ...extra });
    setPicks([]);
  }

  /** Plays the cards, or asks for the color or player they still need. */
  function play(cards: number[]) {
    if (needsColor(cards[0]) || swapTargets(view, cards[0], cards.length).length > 1) {
      setPicks(cards);
      setReady(true);
      setPickedColor(null);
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

  function pickColor(color: Color) {
    if (spinning) onAction({ type: "roulette", color });
    else if (targets.length > 1) setPickedColor(color);
    else submit(choosing, { color });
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
        return `${who} played ${event.cards.map(cardName).join(", ")}${!needsColor(event.cards[0]) ? "" : ` and chose ${COLOR_NAMES[event.color]}`}`;
      case "draw":
        return `${who} drew ${event.count === 1 ? "a card" : `${event.count} cards`}`;
      case "pass":
        return `${who} kept the card`;
      case "cancel":
        return `${who} cancelled the penalty`;
      case "uno":
        return `${who} called UNO!`;
      case "caught":
        return `${nameOf(event.by)} caught ${event.seat === view.seat ? "you" : who}: 2 more cards`;
      case "swap":
        return `${who} swapped hands with ${event.target === view.seat ? "you" : nameOf(event.target)}`;
      case "rotate":
        return "Every hand moved along";
      case "shuffle":
        return "All hands were shuffled";
      case "dump":
        return `${who} dropped ${event.count} more`;
      case "roulette":
        return `${who} chose ${COLOR_NAMES[event.color]} and draws until it shows up`;
      case "left":
        return `${who} left`;
    }
  }

  const canAnswer = view.hand.some((card) => canPlay(view, card));
  let status = `${nameOf(view.turn)}’s turn`;
  if (view.winner !== null) status = view.winner === view.seat ? "You win!" : `${nameOf(view.winner)} wins!`;
  else if (spinning) status = "Pick a color to draw for";
  else if (myTurn && view.roulette) status = `Draw until you get ${COLOR_NAMES[view.color]}`;
  else if (myTurn && view.pending > 0) status = canAnswer ? `Answer it, or draw ${view.pending}` : `Draw ${view.pending}`;
  else if (myTurn && view.drawn !== null) status = `You drew ${cardName(view.drawn)}. Play it?`;
  else if (myTurn) status = "Your turn";

  const top = view.discard[view.discard.length - 1];
  const pile = view.discard.slice(-PILE_SIZE);
  const hand = sortHand(view.hand, view.rules.sets);
  const lastPlay = view.log.findLast((event) => event.type === "play");
  const iPlayedTop = lastPlay?.seat === view.seat;
  const canCall =
    !over && !view.rules.automatic && (view.exposed === view.seat ||
      (myTurn && view.called !== view.seat && canReachOne(view, view.hand)));
  const canCatch = !over && view.exposed !== null && view.exposed !== view.seat;

  const canDraw = myTurn && view.drawn === null && !spinning && choosing.length === 0;
  let deckHint: string | null = null;
  if (canDraw && view.roulette) deckHint = `Draw until ${COLOR_NAMES[view.color]}`;
  else if (canDraw && view.pending > 0) deckHint = `Draw ${view.pending}×`;
  else if (canDraw && !canAnswer) deckHint = "Draw";

  // A catch goes first: it is gone after the next move, and calling UNO is not.
  let pileHint: string | null = null;
  if (canCatch) pileHint = `Catch ${players[view.exposed!].name}!`;
  else if (canCall) pileHint = "UNO!";
  const calledUno = !over && view.called === view.seat;

  return (
    <MotionConfig reducedMotion="user" transition={SPRING}>
      <div className={styles.table} ref={table}>
        <aside className={styles.side}>
          <p className={styles.status} role="status" data-turn={myTurn} data-over={over}>
            <span key={status}>{status}</span>
          </p>
          {!over && turnSecondsLeft !== null && (
            <p className={styles.timer} data-hot={myTurn && turnSecondsLeft <= 10} role="timer">
              {turnSecondsLeft}s
            </p>
          )}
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
            {mergeDraws(view.log).slice(-4).map((event, i) => <li key={i}>{describe(event)}</li>)}
          </ol>
        </aside>

        <div className={styles.felt}>
          <ul className={styles.opponents} data-layout={layout} aria-label="Other players">
            {opponents.map((seat) => {
              // Penalty cards arrive together, once the last one is drawn.
              const count = view.counts[seat] - (seat === view.turn ? view.paid : 0);
              const backs = layout === "names" ? 0 : Math.min(count, layout === "fans" ? MAX_FAN : MAX_BACKS);
              return (
                <li key={seat} data-seat={seat} data-turn={!over && view.turn === seat}>
                  <span className={styles.who}>
                    <strong>{players[seat].name}</strong>
                    <span>
                      <b key={count}>{count}</b> {count === 1 ? "card" : "cards"}
                      {layout !== "names" && ` · ${players[seat].wins} ${players[seat].wins === 1 ? "win" : "wins"}`}
                      {players[seat].bot && " · bot"}
                      {players[seat].away && " · away"}
                    </span>
                  </span>
                  <span className={layout === "fans" ? styles.fan : styles.backs}>
                    {Array.from({ length: backs }, (_, i) => (
                      <span key={i} style={{ "--offset": backs > 1 ? (i / (backs - 1)) * 2 - 1 : 0 } as CSSProperties}>
                        <CardBack />
                      </span>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className={styles.center}>
            <button
              type="button"
              data-deck
              className={styles.deck}
              aria-label={`${deckHint ?? "Draw"} from the deck, ${view.deckCount} cards left`}
              disabled={busy || !canDraw}
              onClick={() => onAction({ type: "draw" })}
            >
              <CardBack />
              <span className={styles.count} aria-hidden="true">{view.deckCount}</span>
              {deckHint && <span className={styles.bubble} data-hot={view.pending > 0 || view.roulette !== null}>{deckHint}</span>}
            </button>
            <button
              type="button"
              className={styles.pile}
              aria-label={`${pileHint ? `${pileHint} ` : ""}Top card: ${cardName(top)}`}
              disabled={busy || !pileHint}
              onClick={() => onAction({ type: canCatch ? "catch" : "uno" })}
            >
              {pile.map((card) => (
                <motion.span
                  key={card}
                  layoutId={`card-${card}`}
                  initial={iPlayedTop ? false : { y: -220, scale: 1.5, rotate: -40 }}
                  animate={{ y: 0, scale: 1, rotate: ((card * 47) % 25) - 12 }}
                >
                  <CardFace card={card} />
                </motion.span>
              ))}
              {(pileHint || calledUno) && (
                <span className={styles.bubble} data-hot={pileHint !== null}>{pileHint ?? "UNO called"}</span>
              )}
            </button>
            {shout && <p key={moment} className={styles.shout} aria-hidden="true">{shout}</p>}
          </div>

          {over ? (
            <section className={`${styles.panel} ${styles.result}`}>{children}</section>
          ) : (
            <>
              {view.seat === -1 && <p className={styles.watching}>You are watching. You play in the next round.</p>}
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

              {(error || choosing.length > 0 || spinning || (myTurn && view.drawn !== null)) && <div className={styles.bar}>
                {error && <p role="alert" className={styles.error}>{error}</p>}
                {building && (
                  <div role="group" aria-label="Your set">
                    <p className={styles.hint} data-valid={playable(choosing[0])}>
                      {playable(choosing[0])
                        ? "Tap more of the same card. The last one sets the color."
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
                    </div>
                  </div>
                )}
                {choosing.length === 0 && myTurn && view.drawn !== null && (
                  <button type="button" className={styles.btn} data-tone="blue" disabled={busy} onClick={() => onAction({ type: "pass" })}>
                    Keep it and pass
                  </button>
                )}
                {((choosing.length > 0 && ready) || spinning) && (
                  <div role="group" aria-label={askColor || spinning ? "Pick a color" : "Swap hands with"}>
                    <p>{askColor || spinning ? "Pick a color" : "Swap hands with"}</p>
                    <div className={styles.choices}>
                      {!askColor && !spinning
                        ? targets.map((seat) => (
                            <button key={seat} type="button" className={styles.btn} data-tone="blue" onClick={() => submit(choosing, { color: pickedColor ?? undefined, target: seat })}>
                              {players[seat].name} ({view.counts[seat]})
                            </button>
                          ))
                        : COLORS.map((color) => (
                            <button key={color} type="button" className={styles.btn} data-color={color} disabled={busy} onClick={() => pickColor(color)}>
                              {COLOR_NAMES[color]}
                            </button>
                          ))}
                      {!spinning && <button type="button" className={styles.btn} onClick={() => setPicks([])}>Cancel</button>}
                    </div>
                  </div>
                )}
              </div>}
            </>
          )}
        </div>
        <div ref={air} className={styles.air} aria-hidden="true" />
      </div>
    </MotionConfig>
  );
}
