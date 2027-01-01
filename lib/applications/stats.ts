export type Application = {
  firm: string;
  position: string;
  stage1: string;
  stage2: string;
  stage3: string;
  result: string;
  applied: string; // "YYYY-MM-DD"; empty when the sheet has no valid date
  updated: string;
};

export type ApplicationStats = {
  total: number;
  oa: number;
  interview: number;
  final: number;
  offer: number;
  active: number;
  ghosted: number;
  rejected: number;
  withdrawn: number;
  responseRate: number; // percent 0–100
  interviewConversion: number;
  monthly: { month: string; count: number }[]; // month "YYYY-MM", no gaps
  undated: number;
  inProgress: Application[]; // newest activity first
};

const REQUIRED = [
  "Firm",
  "Position",
  "Stage 1",
  "Stage 2",
  "Result",
  "Date Applied",
  "Date of Last Update",
];

/** Columns are found by header name: the tabs do not share one layout. */
export function parseTab(rows: string[][]): Application[] {
  const headers = (rows[0] ?? []).map((h) => h.trim());
  for (const name of REQUIRED) {
    if (!headers.includes(name)) throw new Error(`Sheet column missing: ${name}`);
  }
  const cell = (row: string[], name: string) =>
    (row[headers.indexOf(name)] ?? "").trim();
  const date = (row: string[], name: string) => {
    const value = cell(row, name);
    return /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(value) ? value : "";
  };

  return rows
    .slice(1)
    .map((row) => ({
      firm: cell(row, "Firm"),
      position: cell(row, "Position"),
      stage1: cell(row, "Stage 1"),
      stage2: cell(row, "Stage 2"),
      stage3: cell(row, "Stage 3"),
      result: cell(row, "Result"),
      applied: date(row, "Date Applied"),
      updated: date(row, "Date of Last Update"),
    }))
    .filter((app) => app.firm !== "");
}

export function percentOf(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

function countByMonth(dates: string[]): { month: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const d of dates) {
    const month = d.slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  const months = [...counts.keys()].sort();
  if (months.length === 0) return [];

  const out: { month: string; count: number }[] = [];
  const last = months[months.length - 1];
  let [y, m] = months[0].split("-").map(Number);
  for (;;) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ month, count: counts.get(month) ?? 0 });
    if (month >= last) return out;
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
}

const early = (app: Application, pattern: RegExp) =>
  pattern.test(app.stage1) || pattern.test(app.stage2);

/** Same counting rules as the sheet's "Pipeline Flow" tab. */
export function computeStats(apps: Application[]): ApplicationStats {
  const count = (test: (app: Application) => boolean) => apps.filter(test).length;
  const isActive = (app: Application) =>
    app.result === "" || /pending/i.test(app.result);

  const total = apps.length;
  const oa = count((a) => early(a, /OA/i));
  const interview = count((a) => early(a, /interview/i));
  // The sheet leaves out rejections whose Stage 1 says "Applied".
  const directRejections = count(
    (a) => /rejected/i.test(a.result) && a.stage1 === "" && a.stage2 === "",
  );
  const dated = apps.filter((a) => a.applied !== "");
  const activity = (a: Application) => a.updated || a.applied;

  return {
    total,
    oa,
    interview,
    final: count((a) => /final/i.test(a.stage3)),
    offer: count((a) => /offer/i.test(a.result)),
    active: count(isActive),
    ghosted: count((a) => /ghosted/i.test(a.result)),
    rejected: count((a) => /rejected/i.test(a.result)),
    withdrawn: count((a) => /withdrawal/i.test(a.result)),
    responseRate: percentOf(oa + directRejections, total),
    interviewConversion: percentOf(interview, oa),
    monthly: countByMonth(dated.map((a) => a.applied)),
    undated: total - dated.length,
    inProgress: apps
      .filter((a) => isActive(a) && early(a, /OA|interview/i))
      .sort((a, b) => activity(b).localeCompare(activity(a))),
  };
}
