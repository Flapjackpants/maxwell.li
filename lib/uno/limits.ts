/** Apart from rooms.ts, which only runs on the server. */
export const MAX_CHAT_LENGTH = 200;

/** Minigames. The rules show and bets are open this long, unless everyone answers sooner. */
export const INTRO_MS = 10_000;
/** What each player has on the clock at the start of a minigame. */
export const CLOCK_MS = 20_000;
/** Every minigame move adds this much to the clock of whoever made it. */
export const MOVE_MS = 5000;

/** How long it takes to deal the hands of a new round or after Shuffle Hands. Nobody is on the clock until then. */
export const DEAL_MS = 2000;
