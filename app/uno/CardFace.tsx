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
