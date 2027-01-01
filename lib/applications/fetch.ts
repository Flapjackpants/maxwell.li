import { computeStats, parseTab, type ApplicationStats } from "./stats";

const TABS = ["'Summer ''27'!A:I", "'Muse'!A:I"];

/** Google refused the stored login: it expired or lacks the Sheets permission. */
export class GoogleAccessError extends Error {}

export async function fetchApplicationStats(
  accessToken: string,
): Promise<ApplicationStats> {
  const sheetId = process.env.APPLICATIONS_SHEET_ID?.trim();
  if (!sheetId) throw new Error("APPLICATIONS_SHEET_ID is not set");

  const qs = new URLSearchParams(TABS.map((range) => ["ranges", range]));
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values:batchGet?${qs}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
  );
  if (!res.ok) {
    const message = `Google Sheets error: ${res.status} ${(await res.text()).slice(0, 300)}`;
    if (res.status === 401 || res.status === 403) {
      throw new GoogleAccessError(message);
    }
    throw new Error(message);
  }

  const data = (await res.json()) as { valueRanges?: { values?: string[][] }[] };
  return computeStats(
    TABS.flatMap((_, i) => parseTab(data.valueRanges?.[i]?.values ?? [])),
  );
}
