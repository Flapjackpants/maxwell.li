export const START_ELO = 800;
export const MAX_ELO = 2500;

export type Rated = { elo: number; bot: boolean };

/** Points the winner takes from one loser. Beating a stronger player is worth more. */
export function pairPoints(winner: Rated, loser: Rated, players: number): number {
  const expected = 1 / (1 + 10 ** ((loser.elo - winner.elo) / 400));
  const stake = (32 * Math.log2(players)) / (players - 1);
  return stake * (1 - expected) * (winner.bot || loser.bot ? 0.5 : 1);
}

/** The change that keeps a rating between 0 and the maximum. */
export function clampChange(elo: number, change: number): number {
  return Math.max(0, Math.min(MAX_ELO, Math.round(elo + change))) - elo;
}
