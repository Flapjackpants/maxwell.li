"use client";

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { MotionConfig, motion, useAnimate, useReducedMotion } from "framer-motion";
import {
  canPlay,
  canReachOne,
  cardOf,
  CARDS,
  COLORS,
  needsColor,
  setMates,
  targetsFor,
  type Action,
  type Color,
  type GameEvent,
  type View,
} from "@/lib/uno/engine";
import { isGameCard } from "@/lib/uno/minigames";
import { cardCues, cuesFor } from "@/lib/uno/cues";
import { dealFor, type Arrival } from "@/lib/uno/deal";
import { DEAL_MS } from "@/lib/uno/limits";
import { useMediaQuery } from "@/app/components/ScrollScene";
import { CARD_HELP, CardBack, CardFace, cardName, COLOR_NAMES, GAME_NAMES } from "./CardFace";
import { Minigame, MinigameResult } from "./Minigame";
import { Odds } from "./Odds";
import { PlayerName } from "./PlayerName";
import { playCues, setScene } from "./sound";
import styles from "./uno.module.css";

export type TablePlayer = { name: string; color: number; wins: number; away?: boolean; bot?: boolean };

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
/** Between two cards flying out of the deck, and between two numbers of the draw counter. */
const COUNT_STEP_MS = 130;
/** Leaves the last moments of a deal to the first card of the pile. */
const DEAL_FLIGHTS_MS = DEAL_MS - 300;
const MAX_DEAL_STEP_MS = 150;
/** In a big deal, one flying card stands for several. */
const MAX_DEAL_FLIGHTS = 60;
/** Seconds between the cards of one move as they land on the pile. */
const LANDING_GAP = 0.16;
const LONG_PRESS_MS = 400;
/** The turn timer ticks out loud from here on. */
const URGENT_SECONDS = 5;
/** How long the final board of a minigame stays up. */
const RESULT_MS = 4000;
const SPRING = { type: "spring", stiffness: 420, damping: 26 } as const;

const VALUES = [...new Set(CARDS.map((card) => card.value))];

/** Groups the hand by color, or by number while numbers can be played together. */
function sortHand(hand: number[], byNumber: boolean): number[] {
  const face = (card: number) => card % CARDS.length;
  const rank = (card: number) => (byNumber ? VALUES.indexOf(cardOf(card).value) : 0);
  return [...hand].sort((a, b) => rank(a) - rank(b) || face(a) - face(b) || a - b);
}

type Target = { x: number; y: number; scale: number };

/** Flies a card back from the deck to the middle of a target. */
function fly(air: HTMLElement, deck: Element, target: Target, delay: number, onLand?: () => void): Animation {
  const origin = air.getBoundingClientRect();
  const from = deck.getBoundingClientRect();
  const card = document.createElement("span");
  card.className = styles.back;
  air.append(card);
  const endX = target.x - from.width / 2 - origin.left;
  const endY = target.y - from.height / 2 - origin.top;
  const animation = card.animate(
    [
      { transform: `translate(${from.left - origin.left}px, ${from.top - origin.top}px)`, opacity: 1 },
      { transform: `translate(${endX}px, ${endY}px) rotate(180deg) scale(${target.scale})`, opacity: 1 },
    ],
    { duration: FLIGHT_MS, delay, easing: "ease-in-out", fill: "backwards" },
  );
  animation.finished
    .then(onLand)
    .catch(() => {})
    .then(() => card.remove());
  return animation;
}

function middleOf(element: Element): Target {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2, scale: 0.5 };
}

/** Sends a card back from the deck to the seat of everyone else who just drew. */
function useFlights(
  table: React.RefObject<HTMLDivElement | null>,
  air: React.RefObject<HTMLDivElement | null>,
  view: View,
  skip: boolean,
) {
  const seen = useRef(view.eventCount);

  useEffect(() => {
    const count = view.eventCount - seen.current;
    seen.current = view.eventCount;
    const deck = table.current?.querySelector("[data-deck]");
    if (count <= 0 || skip || !deck || !air.current) return;
    let order = 0;
    for (const event of view.log.slice(-count)) {
      const cards = event.type === "draw" ? event.count : event.type === "caught" ? 2 : 0;
      const seat = table.current?.querySelector(`[data-seat="${event.seat}"]`);
      if (!seat || event.seat === view.seat) continue;
      for (let i = 0; i < cards; i += 1) {
        fly(air.current, deck, middleOf(seat), order * COUNT_STEP_MS);
        order += 1;
      }
    }
  }, [table, air, view, skip]);
}

/**
 * Deals cards out of the deck one by one: whole hands in a new round and after Shuffle Hands, and what a minigame cost.
 * Returns the cards that are still on their way.
 */
function useDeal(
  table: React.RefObject<HTMLDivElement | null>,
  air: React.RefObject<HTMLDivElement | null>,
  view: View,
  paused: boolean,
  skip: boolean,
): { coming: Arrival[]; fresh: boolean } {
  const [seen, setSeen] = useState<Pick<View, "eventCount" | "winner"> | null>(null);
  const [deal, setDeal] = useState<{ arrivals: Arrival[]; fresh: boolean; landed: number } | null>(null);
  const { eventCount, winner } = view;
  if (seen?.eventCount !== eventCount || seen.winner !== winner) {
    setSeen({ eventCount, winner });
    const next = skip ? null : dealFor(seen, view);
    if (next) setDeal({ ...next, landed: 0 });
    else if (winner !== null) setDeal(null);
  }

  const arrivals = deal?.arrivals;
  useEffect(() => {
    if (!arrivals || paused) return;
    const deck = table.current?.querySelector("[data-deck]");
    if (!deck || !air.current) {
      // A minigame is in the way.
      const timer = setTimeout(() => setDeal(null));
      return () => clearTimeout(timer);
    }
    const perFlight = Math.ceil(arrivals.length / MAX_DEAL_FLIGHTS);
    const flights = Math.ceil(arrivals.length / perFlight);
    const step = Math.min(MAX_DEAL_STEP_MS, (DEAL_FLIGHTS_MS - FLIGHT_MS) / Math.max(1, flights - 1));
    const dealt = new Map<number, number>();
    const animations = Array.from({ length: flights }, (_, i) => {
      const { seat, card } = arrivals[i * perFlight];
      const lap = dealt.get(seat) ?? 0;
      dealt.set(seat, lap + 1);
      const slot = table.current!.querySelector(`[data-card="${card}"]`);
      const place = table.current!.querySelector(`[data-seat="${seat}"]`);
      let target = middleOf(slot ?? place?.querySelectorAll("[data-coming='true']")[lap] ?? place ?? deck);
      // A card in the hand can be wider than the part of it that shows.
      if (slot) target = { ...target, x: slot.getBoundingClientRect().left + deck.getBoundingClientRect().width / 2, scale: 1 };
      return fly(air.current!, deck, target, i * step, () =>
        setDeal((old) => (old?.arrivals === arrivals ? { ...old, landed: Math.min(arrivals.length, (i + 1) * perFlight) } : old)),
      );
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, [table, air, arrivals, paused]);

  return { coming: deal?.arrivals.slice(deal.landed) ?? [], fresh: deal?.fresh === true };
}

/** The events that ended the latest minigame, until they are dismissed or time runs out. */
function useMinigameEnd({ log, eventCount }: View): [GameEvent[] | null, () => void] {
  const [seen, setSeen] = useState(eventCount);
  const [ending, setEnding] = useState<GameEvent[] | null>(null);
  if (seen !== eventCount) {
    setSeen(eventCount);
    const fresh = eventCount > seen ? log.slice(seen - eventCount) : [];
    const at = fresh.findLastIndex((event) => event.type === "duelEnd");
    if (at !== -1) setEnding(fresh.slice(at));
    else if (eventCount < seen) setEnding(null);
  }
  useEffect(() => {
    if (!ending) return;
    const timer = setTimeout(() => setEnding(null), RESULT_MS);
    return () => clearTimeout(timer);
  }, [ending]);
  return [ending, () => setEnding(null)];
}

/** Plays the sounds of a round, and its music until it ends. */
function useSounds(view: View, urgent: number | null) {
  const heard = useRef<View | null>(null);
  const over = view.winner !== null;

  useEffect(() => {
    playCues(cuesFor(heard.current, view));
    heard.current = view;
  }, [view]);

  useEffect(() => {
    if (urgent !== null) playCues(["tick"]);
  }, [urgent]);

  useEffect(() => setScene(over ? "lobby" : "game"), [over]);
  useEffect(() => () => setScene("lobby"), []);
}

/** Tracks which card is hovered, focused by keyboard, or held down on a touch screen. Letting go of a held card does not play it. */
function usePeek() {
  const [peek, setPeek] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const stop = () => {
    clearTimeout(timer.current);
    setPeek(null);
  };
  const peekProps = (card: number) => ({
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType === "mouse") setPeek(card);
    },
    onPointerDown: (event: React.PointerEvent) => {
      held.current = false;
      if (event.pointerType === "mouse") return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        held.current = true;
        setPeek(card);
      }, LONG_PRESS_MS);
    },
    onPointerUp: (event: React.PointerEvent) => {
      if (event.pointerType !== "mouse") stop();
    },
    onPointerLeave: stop,
    onPointerCancel: stop,
    onFocus: (event: React.FocusEvent) => {
      if (event.target.matches(":focus-visible")) setPeek(card);
    },
    onBlur: stop,
    onContextMenu: (event: React.MouseEvent) => {
      if (held.current) event.preventDefault();
    },
    onClickCapture: (event: React.MouseEvent) => {
      if (held.current) event.stopPropagation();
      held.current = false;
    },
  });
  return { peek, peekProps };
}

/** Whether the cards of the hand are in more than one row. Only a single row looks like a held fan. */
function useWrapped(hand: RefObject<HTMLUListElement | null>, count: number): boolean {
  const [wrapped, setWrapped] = useState(false);
  useEffect(() => {
    if (!hand.current) return;
    // It also reports once right away, so a new number of cards is measured too.
    const observer = new ResizeObserver(([{ target }]) => {
      const [first, last] = [target.firstElementChild, target.lastElementChild] as (HTMLElement | null)[];
      setWrapped(first?.offsetTop !== last?.offsetTop);
    });
    observer.observe(hand.current);
    return () => observer.disconnect();
  }, [hand, count]);
  return wrapped;
}

/** Counts up to the cards drawn so far, and fades once the whole penalty is in. */
function DrawCount({ count, done }: { count: number; done: boolean }) {
  const [shown, setShown] = useState(1);
  useEffect(() => {
    if (shown >= count) return;
    const timer = setTimeout(() => setShown(shown + 1), COUNT_STEP_MS);
    return () => clearTimeout(timer);
  }, [shown, count]);
  return (
    <p className={styles.shout} data-count={done && shown >= count ? "done" : "up"} aria-hidden="true">
      +{shown}
    </p>
  );
}

/** Big pop-up word for the moments that deserve one. */
function shoutFor(event: GameEvent | undefined): string | null {
  switch (event?.type) {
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
  view: live,
  players,
  turnSecondsLeft = null,
  clocks = null,
  busy,
  error,
  onAction,
  onTint,
  children,
}: {
  view: View;
  players: TablePlayer[];
  turnSecondsLeft?: number | null;
  /** By side, the seconds that everyone in the running minigame has left. */
  clocks?: number[] | null;
  busy: boolean;
  error: string | null;
  onAction: (action: Action) => void | Promise<void>;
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
  /** Cards already on the pile here while the server still checks the move. */
  const [sent, setSent] = useState<{ cards: number[]; color: Color; at: number } | null>(null);
  const waiting = sent !== null && sent.at === live.eventCount;
  /** Shown as done right away, while the server still hears about it. */
  const [calling, setCalling] = useState<"uno" | "catch" | null>(null);
  const view: View = waiting
    ? {
        ...live,
        hand: live.hand.filter((card) => !sent.cards.includes(card)),
        discard: [...live.discard, ...sent.cards],
        color: sent.color,
      }
    : live;
  const [table, animate] = useAnimate<HTMLDivElement>();
  const reducedMotion = useReducedMotion();
  const air = useRef<HTMLDivElement>(null);
  useFlights(table, air, live, reducedMotion === true);
  const { peek, peekProps } = usePeek();
  const wide = useMediaQuery("(min-width: 900px)");
  const over = view.winner !== null;
  const duel = over ? null : view.duel;
  const [minigameEnd, closeMinigameEnd] = useMinigameEnd(live);
  const ending = over || duel ? null : minigameEnd;
  const { coming, fresh } = useDeal(table, air, live, ending !== null, reducedMotion === true);
  const dealing = coming.length > 0 && !over && !duel;
  const comingTo = (seat: number) => (dealing ? coming.filter((arrival) => arrival.seat === seat).length : 0);

  const inMinigame = duel !== null;

  // The page may still be scrolled down from the lobby or a long hand.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [over, inMinigame]);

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
  /** The penalty being drawn now, or the one that was just finished. */
  let drawn = live.paid > 0 ? live.paid : null;
  // The result of a minigame already says what its loser drew.
  if (!drawn && lastEvent?.type === "draw" && lastEvent.count > 1 && !["duelEnd", "bets", "places"].includes(view.log.at(-2)?.type ?? "")) {
    drawn = lastEvent.count;
  }
  // The number of the event on screen. A penalty gets its event with the last card, so it has the same number throughout.
  const moment = live.paid > 0 ? live.eventCount : live.eventCount - 1;
  const shaking = shout !== null || drawn !== null;

  useEffect(() => {
    if (shaking && !reducedMotion) {
      animate(table.current, { x: [0, -9, 8, -5, 3, 0] }, { duration: 0.35 });
    }
  }, [moment, shaking, reducedMotion, animate, table]);

  const myTurn = !over && !waiting && !duel && !ending && !dealing && view.turn === view.seat;
  const myMove = duel !== null && !duel.intro && view.turn === view.seat;
  useSounds(live, (myTurn || myMove) && turnSecondsLeft !== null && turnSecondsLeft <= URGENT_SECONDS ? turnSecondsLeft : null);
  const playable = (card: number) => myTurn && canPlay(view, card);
  // Picks from before the table changed no longer count.
  const choosing =
    picks.some(playable) && picks.every((card) => view.hand.includes(card)) ? picks : [];
  const building = choosing.length > 0 && !ready;
  const spinning = myTurn && view.roulette === "choose";
  const askColor = choosing.length > 0 && needsColor(choosing[0]) && pickedColor === null;
  const targets = choosing.length > 0 ? targetsFor(view, choosing[0], choosing.length) : [];
  const pickingColor = spinning || (choosing.length > 0 && ready && askColor);
  const aiming = choosing.length > 0 && ready && !askColor;
  const canJoin = (card: number) =>
    building && (choosing.includes(card) || setMates(view.rules, view.hand, choosing[0]).includes(card));

  const nameOf = (seat: number) => (seat === view.seat ? "You" : players[seat].name);
  const colorOf = (seat: number) => players[seat].color;
  const opponents = players
    .map((_, i) => (Math.max(0, view.seat) + i) % players.length)
    .filter((seat) => seat !== view.seat && !view.gone[seat]);
  const layout =
    opponents.length <= (wide ? FANS_ON_DESKTOP : FANS_ON_PHONE)
      ? "fans"
      : opponents.length <= MAX_TILES ? "tiles" : "names";

  // A crowd has no room for tiles to tap, so it gets a list of names below the hand.
  const tapTargets = aiming && layout !== "names";

  const handList = useRef<HTMLUListElement>(null);
  const wrapped = useWrapped(handList, over ? 0 : view.hand.length);

  // A long hand can push the pile and the other players off the screen, and the choice is made there.
  useEffect(() => {
    if (pickingColor || tapTargets) table.current?.querySelector("[data-choice]")?.scrollIntoView({ block: "nearest" });
  }, [table, pickingColor, tapTargets]);

  async function submit(cards: number[], extra: { color?: Color; target?: number } = {}) {
    const [card, ...then] = cards;
    const color = extra.color ?? cardOf(cards[cards.length - 1]).color ?? live.color;
    playCues(cardCues(cards));
    setPicks([]);
    setSent({ cards, color, at: live.eventCount });
    await onAction({ type: "play", card, then, ...extra });
    setSent(null);
  }

  /** Plays the cards, or asks for the color or player they still need. */
  function play(cards: number[]) {
    if (needsColor(cards[0]) || targetsFor(view, cards[0], cards.length).length > 1) {
      playCues(["tap"]);
      setPicks(cards);
      setReady(true);
      setPickedColor(null);
    } else {
      submit(cards);
    }
  }

  function tapCard(card: number) {
    if (canJoin(card)) {
      playCues(["tap"]);
      setPicks(choosing.includes(card) ? choosing.filter((id) => id !== card) : [...choosing, card]);
    } else if (setMates(view.rules, view.hand, card).length > 0) {
      playCues(["tap"]);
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
      case "duel":
        if (event.target === null) return `${who} started ${GAME_NAMES[event.kind]} for the table`;
        return `${who} challenged ${event.target === view.seat ? "you" : nameOf(event.target)} to ${GAME_NAMES[event.kind]}`;
      case "duelEnd":
        return event.winner === null
          ? `${GAME_NAMES[event.duel.kind]} ended in a tie`
          : `${nameOf(event.winner)} won ${GAME_NAMES[event.duel.kind]}`;
      case "bets":
        return event.changes
          .map(({ seat, change }) => `${nameOf(seat)} ${change < 0 ? `got rid of ${-change}` : `drew ${change}`} on a bet`)
          .join(", ");
      case "places":
        return event.changes.map(({ seat, change }) => `${nameOf(seat)} drew ${change}`).join(", ");
      case "left":
        return `${who} left`;
    }
  }

  const canAnswer = view.hand.some((card) => canPlay(view, card));
  let status = `${nameOf(view.turn)}’s turn`;
  if (view.winner !== null) status = view.winner === view.seat ? "You win!" : `${nameOf(view.winner)} wins!`;
  else if (duel?.intro) status = `${GAME_NAMES[duel.kind]}: ${duel.seats.map(nameOf).join(" against ")}`;
  else if (myMove) status = `Your move in ${GAME_NAMES[duel.kind]}`;
  else if (spinning) status = "Pick a color to draw for";
  else if (myTurn && view.roulette) status = `Draw until you get ${COLOR_NAMES[view.color]}`;
  else if (myTurn && view.pending > 0) status = canAnswer ? `Answer it, or draw ${view.pending}` : `Draw ${view.pending}`;
  else if (myTurn && view.drawn !== null) status = `You drew ${cardName(view.drawn)}. Play it?`;
  else if (view.turn === view.seat) status = "Your turn";

  const top = view.discard[view.discard.length - 1];
  const hand = sortHand(view.hand, view.rules.sets);
  const lastPlayAt = view.log.findLastIndex((event) => event.type === "play");
  const lastPlay = view.log[lastPlayAt];
  const iPlayedTop = waiting || lastPlay?.seat === view.seat;
  // Every card of the last move lands on its own, including those that Discard All took along.
  const dump = view.log[lastPlayAt + 1];
  let landed = 1;
  if (waiting) landed = sent.cards.length;
  else if (lastPlay?.type === "play") landed = lastPlay.cards.length + (dump?.type === "dump" ? dump.count : 0);
  const pile = view.discard.slice(-Math.max(PILE_SIZE, landed + 1));
  // These can change whole hands, so wait for the server before offering UNO.
  const movesHands = waiting && ["shuffle", "swap", ...(view.rules.sevenZero ? ["7", "0"] : [])].includes(cardOf(sent.cards[0]).value);
  const leftOne = waiting && !movesHands && view.hand.length === 1 && view.called !== view.seat;
  const canCall =
    !over && !view.rules.automatic && calling !== "uno" && (view.exposed === view.seat || leftOne ||
      (myTurn && view.called !== view.seat && canReachOne(view, view.hand)));
  const canCatch = !over && calling !== "catch" && view.exposed !== null && view.exposed !== view.seat;

  const canDraw = myTurn && view.drawn === null && !spinning && choosing.length === 0;
  let deckHint: string | null = null;
  if (canDraw && view.roulette) deckHint = `Draw until ${COLOR_NAMES[view.color]}`;
  else if (canDraw && view.pending > 0) deckHint = `Draw ${view.pending}×`;
  else if (canDraw && !canAnswer) deckHint = "Draw";
  const help = peek !== null && view.hand.includes(peek) ? CARD_HELP[cardOf(peek).value] : undefined;
  const deckBubble = deckHint ?? (!over && view.pending > 0 ? `+${view.pending + view.paid}` : null);

  // A catch goes first: it is gone after the next move, and calling UNO is not.
  let pileHint: string | null = null;
  if (canCatch) pileHint = `Catch ${players[view.exposed!].name}!`;
  else if (canCall) pileHint = "UNO!";
  const calledUno = !over && (view.called === view.seat || calling === "uno");

  async function callOrCatch() {
    const type = canCatch ? "catch" : "uno";
    playCues([type === "uno" ? "uno" : "tap"]);
    setCalling(type);
    await onAction({ type });
    setCalling(null);
  }

  const swapOrChallenge = choosing.length > 0 && isGameCard(cardOf(choosing[0]).value) ? "Challenge who?" : "Swap hands with who?";

  const cancel = <button type="button" className={styles.btn} onClick={() => setPicks([])}>Cancel</button>;
  const aimAt = (seat: number) => submit(choosing, { color: pickedColor ?? undefined, target: seat });

  function nameTag(seat: number, count: number, showWins: boolean) {
    const { name, wins, bot, away } = players[seat];
    const active = !over && view.turn === seat;
    return (
      <span className={styles.who} data-turn={active}>
        <PlayerName color={colorOf(seat)}>{seat === view.seat ? "You" : name}</PlayerName>
        {active && !duel && turnSecondsLeft !== null && (
          <span className={styles.timer} data-hot={turnSecondsLeft <= 10} role="timer">{turnSecondsLeft}s</span>
        )}
        <small>
          <b key={count}>{count}</b> {count === 1 ? "card" : "cards"}
          {showWins && ` · ${wins} ${wins === 1 ? "win" : "wins"}`}
          {bot && " · bot"}
          {away && " · away"}
        </small>
      </span>
    );
  }

  return (
    <MotionConfig reducedMotion="user" transition={SPRING}>
      <div className={styles.table} ref={table}>
        <p className="sr-only" role="status">
          {status}. {lastEvent && `${describe(lastEvent)}.`}
        </p>

        <div className={styles.felt}>
          {view.seat === -1 && !over && <Odds view={live} nameOf={nameOf} colorOf={colorOf} />}
          <ul className={styles.opponents} data-layout={layout} aria-label="Other players">
            {opponents.map((seat) => {
              // Penalty cards arrive together, once the last one is drawn.
              const held = view.counts[seat] - (seat === view.turn ? view.paid : 0);
              const count = Math.max(0, held - comingTo(seat));
              // Cards on their way keep their place, so nothing moves while they land.
              const backs = layout === "names" ? 0 : Math.min(held, layout === "fans" ? MAX_FAN : MAX_BACKS);
              return (
                <li key={seat} data-seat={seat}>
                  {nameTag(seat, count, layout !== "names")}
                  <span className={layout === "fans" ? styles.fan : styles.backs}>
                    {Array.from({ length: backs }, (_, i) => (
                      <span key={i} data-coming={i >= count} style={{ "--offset": backs > 1 ? (i / (backs - 1)) * 2 - 1 : 0 } as CSSProperties}>
                        <CardBack />
                      </span>
                    ))}
                  </span>
                  {tapTargets && targets.includes(seat) && (
                    <button
                      type="button"
                      data-choice
                      className={styles.target}
                      aria-label={`${swapOrChallenge} ${players[seat].name}, ${view.counts[seat]} ${view.counts[seat] === 1 ? "card" : "cards"}`}
                      disabled={busy}
                      onClick={() => aimAt(seat)}
                    />
                  )}
                </li>
              );
            })}
          </ul>

          {duel && (
            <Minigame
              view={view}
              duel={duel}
              nameOf={nameOf}
              colorOf={colorOf}
              secondsLeft={turnSecondsLeft}
              clocks={clocks}
              busy={busy}
              onAction={onAction}
            >
              {pileHint && (
                <button type="button" className={styles.btn} data-tone="orange" onClick={callOrCatch}>
                  {pileHint}
                </button>
              )}
            </Minigame>
          )}
          {ending && (
            <MinigameResult
              events={ending}
              seat={view.seat}
              nameOf={nameOf}
              colorOf={colorOf}
              title={describe(ending[0])}
              onClose={closeMinigameEnd}
            />
          )}
          {!duel && !ending && (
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
                {deckBubble && <span className={styles.bubble} data-hot={view.pending > 0 || view.roulette !== null}>{deckBubble}</span>}
              </button>
              {opponents.length > 1 && (
                <span
                  key={view.direction}
                  className={styles.direction}
                  role="img"
                  aria-label={view.direction === 1 ? "Order: forward" : "Order: reversed"}
                >
                  {view.direction === 1 ? "→" : "←"}
                </span>
              )}
              <div className={styles.spot}>
                <button
                  type="button"
                  className={styles.pile}
                  aria-label={`${pileHint ? `${pileHint} ` : ""}Top card: ${cardName(top)}${cardOf(top).color ? "" : `, ${COLOR_NAMES[view.color]}`}`}
                  disabled={!pileHint}
                  onClick={callOrCatch}
                >
                  {!(dealing && fresh) && pile.map((card, i) => (
                    <motion.span
                      key={card}
                      layoutId={`card-${card}`}
                      layoutDependency={view.discard.length}
                      initial={iPlayedTop ? false : { y: -220, scale: 1.5, rotate: -40, opacity: 0 }}
                      animate={{ y: 0, scale: 1, rotate: ((card * 47) % 25) - 12, opacity: 1 }}
                      transition={{ ...SPRING, delay: Math.max(0, i - (pile.length - landed)) * LANDING_GAP }}
                    >
                      <CardFace card={card} paint={card === top ? view.color : null} />
                    </motion.span>
                  ))}
                  {(pileHint || calledUno) && (
                    <span className={styles.bubble} data-hot={pileHint !== null}>{pileHint ?? "UNO called"}</span>
                  )}
                </button>
                {pickingColor && (
                  <div data-choice role="group" aria-label="Pick a color" className={styles.colors}>
                    {COLORS.map((color) => (
                      <button key={color} type="button" className={styles.btn} data-color={color} aria-label={COLOR_NAMES[color]} disabled={busy} onClick={() => pickColor(color)}>
                        {color[0]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {/* Waits for the last card, so it never hides the others landing. */}
              {drawn !== null ? (
                <DrawCount key={moment} count={drawn} done={live.paid === 0} />
              ) : shout && (
                <p key={moment} className={styles.shout} style={{ animationDelay: `${(landed - 1) * LANDING_GAP}s` }} aria-hidden="true">
                  {shout}
                </p>
              )}
            </div>
          )}

          {over ? (
            <section className={`${styles.panel} ${styles.result}`}>
              <p className={styles.score}>{status}</p>
              {children}
            </section>
          ) : (
            <>
              {view.seat === -1 && <p className={styles.watching}>You are watching. You play in the next round.</p>}
              {view.seat !== -1 && <div className={styles.mine}>
                {nameTag(view.seat, Math.max(0, view.hand.length - comingTo(view.seat)), true)}
                {help && <p id="card-help" role="tooltip" className={styles.help}><strong>{cardName(peek!)}</strong> {help}</p>}
              </div>}
              <ul ref={handList} className={styles.hand} aria-label={`Your hand, ${hand.length} cards`} data-turn={myTurn} data-wrapped={wrapped}>
                {hand.map((card, i) => {
                  const order = choosing.indexOf(card) + 1;
                  const offset = hand.length > 1 ? (i / (hand.length - 1)) * 2 - 1 : 0;
                  return (
                    <li
                      key={card}
                      data-card={card}
                      data-coming={dealing && coming.some((arrival) => arrival.card === card)}
                      style={{ "--offset": offset, "--i": i } as CSSProperties}
                      {...peekProps(card)}
                    >
                      <motion.div
                        layoutId={`card-${card}`}
                        layoutDependency={hand.join()}
                        initial={dealing ? false : { y: -160, scale: 0.6, opacity: 0 }}
                        animate={{ y: 0, scale: 1, opacity: 1 }}
                      >
                        <button
                          type="button"
                          className={styles.card}
                          aria-label={building && order > 0 ? `${cardName(card)}, number ${order} in the set` : cardName(card)}
                          aria-describedby={help && peek === card ? "card-help" : undefined}
                          aria-pressed={order > 0 ? true : undefined}
                          disabled={busy || (!playable(card) && !canJoin(card))}
                          onClick={() => tapCard(card)}
                        >
                          <CardFace card={card} />
                          {building && order > 0 && <span className={styles.order} aria-hidden="true">{order}</span>}
                        </button>
                      </motion.div>
                    </li>
                  );
                })}
              </ul>

              {view.seat !== -1 && <div className={styles.bar}>
                {error && <p role="alert" className={styles.error}>{error}</p>}
                {building ? (
                  <div role="group" aria-label="Your set" className={styles.tray}>
                    <p>
                      {playable(choosing[0])
                        ? "Add more of the same card. The last one sets the color."
                        : "Card 1 must match the pile. Tap the cards again to change the order."}
                    </p>
                    {cancel}
                    <button
                      type="button"
                      className={styles.btn}
                      data-tone="orange"
                      disabled={busy || !playable(choosing[0])}
                      onClick={() => play(choosing)}
                    >
                      Play {choosing.length}
                    </button>
                  </div>
                ) : pickingColor || aiming ? (
                  <div className={styles.tray}>
                    <p>{pickingColor ? "Pick a color" : swapOrChallenge}</p>
                    {!spinning && cancel}
                    {aiming && !tapTargets && (
                      <div role="group" aria-label={swapOrChallenge} className={styles.targets}>
                        {targets.map((seat) => (
                          <button key={seat} type="button" className={styles.btn} data-tone="blue" disabled={busy} onClick={() => aimAt(seat)}>
                            {players[seat].name} ({view.counts[seat]})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : myTurn && view.drawn !== null && (
                  <button type="button" className={styles.btn} data-tone="blue" disabled={busy} onClick={() => onAction({ type: "pass" })}>
                    Keep card
                  </button>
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
