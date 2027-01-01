/** Apart from rooms.ts, which only runs on the server. */
export const MAX_CHAT_LENGTH = 200;

/** Minigames. The rules show and bets are open this long, unless everyone answers sooner. */
export const INTRO_MS = 10_000;
/** Each minigame move gets this long, then the player's reserve runs down. */
export const MOVE_MS = 5000;
/** Per player and minigame. */
export const RESERVE_MS = 15_000;
