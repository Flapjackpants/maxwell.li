import type { Rules } from "./engine.ts";

/** Turning Wild +10 on and off three times in a row switches cat mode, the secret video background. */
const FLIPS = 6;

/** `flips` counts how often Wild +10 just changed without another rule changing in between. */
export type CatState = { on: boolean; flips: number };

export const CAT_MODE_OFF: CatState = { on: false, flips: 0 };

export function nextCatMode({ on, flips }: CatState, before: Rules, after: Rules): CatState {
  if (before.wildTen === after.wildTen) return { on, flips: 0 };
  return flips + 1 === FLIPS ? { on: !on, flips: 0 } : { on, flips: flips + 1 };
}
