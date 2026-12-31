import { ArrowLeftRight, Ban, CircleOff, Dices, Handshake, Layers, Shuffle } from "lucide-react";
import { cardOf, type Color, type Value } from "@/lib/uno/engine";
import styles from "./uno.module.css";

export const COLOR_NAMES: Record<Color, string> = {
  red: "Red",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
};

const VALUE_NAMES: Partial<Record<Value, string>> = {
  skip: "Skip",
  reverse: "Reverse",
  draw2: "+2",
  wild: "Wild",
  wild4: "Wild +4",
  shuffle: "Shuffle Hands",
  swap: "Swap Hands",
  skipAll: "Skip Everyone",
  discardAll: "Discard All",
  wild6: "Wild +6",
  wild10: "Wild +10",
  roulette: "Color Roulette",
};

/** What the less familiar cards do. */
export const CARD_HELP: Partial<Record<Value, string>> = {
  wild: "Goes on anything. Pick the next color.",
  wild4: "Pick the next color. The next player draws 4.",
  wild6: "Pick the next color. The next player draws 6.",
  wild10: "Pick the next color. The next player draws 10.",
  shuffle: "Pick the next color. Every hand is shuffled together and dealt back out.",
  swap: "Pick the next color, then trade hands with a player you choose.",
  skipAll: "Skips everyone else, so you take another turn.",
  discardAll: "Also drops every other card you hold of this color.",
  roulette: "The next player picks a color, then draws until that color shows up.",
};

export function cardName(card: number): string {
  const { color, value } = cardOf(card);
  const name = VALUE_NAMES[value] ?? value;
  return color ? `${COLOR_NAMES[color]} ${name}` : name;
}

function Symbol({ value }: { value: Value }) {
  if (value === "skip") return <Ban />;
  if (value === "reverse") return <ArrowLeftRight />;
  if (value === "draw2") return "+2";
  if (value === "wild4") return "+4";
  if (value === "wild6") return "+6";
  if (value === "wild10") return "+10";
  if (value === "shuffle") return <Shuffle />;
  if (value === "swap") return <Handshake />;
  if (value === "skipAll") return <CircleOff />;
  if (value === "discardAll") return <Layers />;
  if (value === "roulette") return <Dices />;
  if (value === "wild") return "★";
  return value;
}

/**
 * The corner carries the value and a color letter, so overlapped cards stay readable.
 * A wild shows all colors until it is painted in the one that was picked.
 */
export function CardFace({ card, paint = null }: { card: number; paint?: Color | null }) {
  const { value } = cardOf(card);
  const color = cardOf(card).color ?? paint;
  return (
    <span className={styles.face} data-color={color ?? "wild"} data-value={value} aria-hidden="true">
      <span className={styles.corner}>
        <Symbol value={value} />
        {color && <small>{color[0].toUpperCase()}</small>}
      </span>
      <span className={styles.value}><Symbol value={value} /></span>
    </span>
  );
}

export function CardBack() {
  return <span className={styles.back} aria-hidden="true" />;
}
