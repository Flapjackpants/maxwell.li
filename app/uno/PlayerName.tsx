/** Steps around the color wheel, so neighbors in number are far apart in color and no two are ever the same. */
export function playerColor(color: number): string {
  return `oklch(0.8 0.14 ${(25 + color * 137.508) % 360})`;
}

/** A name in the color that its player keeps for as long as they are in the room. */
export function PlayerName({ color, children }: { color: number; children: React.ReactNode }) {
  return <strong style={{ color: playerColor(color), fontWeight: 400 }}>{children}</strong>;
}
