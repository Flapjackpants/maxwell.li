import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { dashboardOauthTokens } from "@/lib/db/schema";
import { decryptSecret, encryptSecret } from "./crypto";
import { refreshGoogleAccessToken } from "./oauth";

type GoogleToken = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string | null;
};

const googleRow = (userId: number) =>
  and(
    eq(dashboardOauthTokens.userId, userId),
    eq(dashboardOauthTokens.provider, "google"),
  );

async function getGoogleToken(userId: number): Promise<GoogleToken | null> {
  const [row] = await db
    .select()
    .from(dashboardOauthTokens)
    .where(googleRow(userId))
    .limit(1);
  if (!row) return null;

  return {
    accessToken: decryptSecret(row.accessTokenEnc),
    refreshToken: row.refreshTokenEnc
      ? decryptSecret(row.refreshTokenEnc)
      : null,
    expiresAt: row.expiresAt,
    scopes: row.scopes,
  };
}

export async function saveGoogleToken(
  userId: number,
  token: GoogleToken,
): Promise<void> {
  const values = {
    accessTokenEnc: encryptSecret(token.accessToken),
    refreshTokenEnc: token.refreshToken
      ? encryptSecret(token.refreshToken)
      : null,
    expiresAt: token.expiresAt,
    scopes: token.scopes,
    updatedAt: new Date(),
  };

  const [existing] = await db
    .select({ id: dashboardOauthTokens.id })
    .from(dashboardOauthTokens)
    .where(googleRow(userId))
    .limit(1);

  if (existing) {
    await db
      .update(dashboardOauthTokens)
      .set(values)
      .where(eq(dashboardOauthTokens.id, existing.id));
  } else {
    await db
      .insert(dashboardOauthTokens)
      .values({ userId, provider: "google", ...values });
  }
}

/** The user's Google access token, refreshed when it is about to expire. */
export async function resolveGoogleAccessToken(
  userId: number,
): Promise<string | null> {
  const stored = await getGoogleToken(userId);
  if (!stored) return null;

  if (
    stored.refreshToken &&
    stored.expiresAt &&
    stored.expiresAt.getTime() < Date.now() + 60_000
  ) {
    try {
      const refreshed = await refreshGoogleAccessToken(stored.refreshToken);
      await saveGoogleToken(userId, { ...stored, ...refreshed });
      return refreshed.accessToken;
    } catch {
      return stored.accessToken;
    }
  }

  return stored.accessToken;
}
