import { ArrowLeftRight, Ban } from "lucide-react";
import { CARDS, type Color, type Value } from "@/lib/uno/engine";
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
};

export function cardName(card: number): string {
  const { color, value } = CARDS[card];
  const name = VALUE_NAMES[value] ?? value;
  return color ? `${COLOR_NAMES[color]} ${name}` : name;
}

function Symbol({ value }: { value: Value }) {
  if (value === "skip") return <Ban />;
  if (value === "reverse") return <ArrowLeftRight />;
  if (value === "draw2") return "+2";
  if (value === "wild4") return "+4";
  if (value === "wild") return "★";
  return value;
}

/** The corner carries the value and a color letter, so overlapped cards stay readable. */
export function CardFace({ card }: { card: number }) {
  const { color, value } = CARDS[card];
  return (
    <span className={styles.face} data-color={color ?? "wild"} aria-hidden="true">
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
