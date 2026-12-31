import { randomInt } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { unoAccounts } from "@/lib/db/schema";
import { MAX_ELO } from "./elo";
import { checkPassword, hashPassword } from "./password";
import type { RatingChange } from "./rooms";

export type Account = {
  id: number;
  username: string;
  elo: number;
  peakElo: number;
  games: number;
  wins: number;
};

const columns = {
  id: unoAccounts.id,
  username: unoAccounts.username,
  elo: unoAccounts.elo,
  peakElo: unoAccounts.peakElo,
  games: unoAccounts.games,
  wins: unoAccounts.wins,
};

export async function loadAccount(id: number | null): Promise<Account | null> {
  if (id === null) return null;
  const [account] = await db.select(columns).from(unoAccounts).where(eq(unoAccounts.id, id)).limit(1);
  return account ?? null;
}

/** Returns null when the name is taken. */
async function insertAccount(
  values: { username: string; passwordHash?: string; discordId?: string },
): Promise<Account | null> {
  const [account] = await db.insert(unoAccounts).values(values).onConflictDoNothing().returning(columns);
  return account ?? null;
}

export async function signUp(username: string, password: string): Promise<Account | null> {
  return insertAccount({ username, passwordHash: await hashPassword(password) });
}

export async function logIn(username: string, password: string): Promise<Account | null> {
  const [row] = await db
    .select({ id: unoAccounts.id, passwordHash: unoAccounts.passwordHash })
    .from(unoAccounts)
    .where(sql`${unoAccounts.username} = ${username} COLLATE NOCASE`)
    .limit(1);
  if (!(await checkPassword(password, row?.passwordHash ?? null))) return null;
  return loadAccount(row.id);
}

export async function accountForDiscord(discordId: string, discordName: string): Promise<Account> {
  const find = async () => {
    const [account] = await db
      .select(columns)
      .from(unoAccounts)
      .where(eq(unoAccounts.discordId, discordId))
      .limit(1);
    return account;
  };
  const base = discordName.replace(/\W/g, "_").slice(0, 12).padEnd(3, "_");
  let username = base;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const account = (await find()) ?? (await insertAccount({ username, discordId }));
    if (account) return account;
    username = `${base}${randomInt(1000, 10_000)}`;
  }
  throw new Error("No free username for this Discord account");
}

/** Adds the changes to what is stored, so two games ending together cannot overwrite each other. */
export async function saveRatings(changes: RatingChange[]) {
  if (changes.length === 0) return;
  const updates = changes.map(({ accountId, change, won }) => {
    const elo = sql`max(0, min(${MAX_ELO}, ${unoAccounts.elo} + ${change}))`;
    return db
      .update(unoAccounts)
      .set({
        elo,
        peakElo: sql`max(${unoAccounts.peakElo}, ${elo})`,
        games: sql`${unoAccounts.games} + 1`,
        wins: sql`${unoAccounts.wins} + ${won ? 1 : 0}`,
      })
      .where(eq(unoAccounts.id, accountId));
  });
  const [first, ...rest] = updates;
  await db.batch([first, ...rest]);
}
