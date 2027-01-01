import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BarList, ColumnChart } from "@/app/youtube/components/Bars";
import { fetchApplicationStats, GoogleAccessError } from "@/lib/applications/fetch";
import { percentOf, type Application, type ApplicationStats } from "@/lib/applications/stats";
import { getAdminSession } from "@/lib/auth/require-user";
import { resolveAccessToken } from "@/lib/dashboard/oauth/flow";
import { db } from "@/lib/db";
import { applicationSnapshot } from "@/lib/db/schema";
import { formatDate, formatMonth, formatPercent } from "@/lib/youtube/format";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Applications — Maxwell Li",
  description: "Live internship application stats",
};

type Result = { stats: ApplicationStats } | { error: "google" | "other" };

// shortcut: numbers seeded by hand, they go stale; drop this and the table once Google is connected.
async function readSnapshot(): Promise<{ stats: ApplicationStats; asOf: string } | null> {
  try {
    const [row] = await db.select().from(applicationSnapshot).limit(1);
    return row ? { stats: JSON.parse(row.statsJson) as ApplicationStats, asOf: row.asOf } : null;
  } catch (err) {
    console.error("[apply] reading the snapshot failed:", err);
    return null;
  }
}

async function loadStats(userId: number): Promise<Result> {
  try {
    const token = await resolveAccessToken(userId, "google");
    if (!token) return { error: "google" };
    return { stats: await fetchApplicationStats(token) };
  } catch (err) {
    console.error("[apply] loading stats failed:", err);
    return { error: err instanceof GoogleAccessError ? "google" : "other" };
  }
}

const latestStage = (a: Application) => a.stage3 || a.stage2 || a.stage1;

export default async function ApplyPage() {
  const session = await getAdminSession();
  if (!session) redirect("/api/auth/discord?returnTo=%2Fapply");

  const result = await loadStats(session.userId);
  const snapshot = "error" in result ? await readSnapshot() : null;

  return (
    <main>
      <header className="page-head">
        <p className="eyebrow">TRACKER // INTERNSHIPS</p>
        <h1 className="page-head__title">Applications</h1>
        <p className="page-head__lede">
          Summer &apos;27 and Muse, from the Employment sheet.
        </p>
        <p className="yt-badge">
          {"stats" in result
            ? "Live"
            : snapshot
              ? `Snapshot from ${formatDate(snapshot.asOf)} · not live`
              : "Not connected"}
        </p>
      </header>
      {"stats" in result ? (
        <Stats stats={result.stats} />
      ) : snapshot ? (
        <Stats stats={snapshot.stats} />
      ) : (
        <p className="dash-banner dash-banner--err" role="alert">
          {result.error === "google" ? (
            <>
              Google did not allow reading the sheet.{" "}
              <Link className="text-link" href="/dashboard/settings">
                Press Connect next to Google in settings
              </Link>
              , using an account that can open it.
            </>
          ) : (
            "Could not load the sheet. Reload to try again; the server log has the details."
          )}
        </p>
      )}
    </main>
  );
}

function Stats({ stats: s }: { stats: ApplicationStats }) {
  const tiles = [
    { label: "Applications", value: s.total.toLocaleString() },
    { label: "Active", value: s.active.toLocaleString() },
    { label: "Response rate", value: formatPercent(s.responseRate) },
    { label: "Interview conversion", value: formatPercent(s.interviewConversion) },
    { label: "Offers", value: s.offer.toLocaleString() },
  ];
  const share = (label: string, count: number) => ({
    label: `${label} (${count.toLocaleString()})`,
    percent: percentOf(count, s.total),
  });

  return (
    <>
      <dl className="yt-kpis">
        {tiles.map((t) => (
          <div key={t.label} className="yt-kpi">
            <dt>{t.label}</dt>
            <dd className="mono-data">{t.value}</dd>
          </div>
        ))}
      </dl>

      <section className="yt-section" aria-labelledby="apply-pipeline-title">
        <h2 className="yt-section__title" id="apply-pipeline-title">
          Pipeline
        </h2>
        <p className="yt-muted">Share of all applications</p>
        <div className="yt-grid">
          <BarList
            title="Stages reached"
            items={[
              share("Submitted", s.total),
              share("OA", s.oa),
              share("Interview", s.interview),
              share("Final", s.final),
              share("Offer", s.offer),
            ]}
          />
          <BarList
            title="Outcomes"
            items={[
              share("Active", s.active),
              share("Ghosted", s.ghosted),
              share("Rejected", s.rejected),
              share("Withdrawn", s.withdrawn),
            ]}
          />
        </div>
      </section>

      <section className="yt-section" aria-labelledby="apply-volume-title">
        <h2 className="yt-section__title" id="apply-volume-title">
          Volume
        </h2>
        <ColumnChart
          title="Applications per month"
          caption={
            s.undated > 0
              ? `By date applied · ${s.undated} without a date not shown`
              : "By date applied"
          }
          points={s.monthly.map((m) => ({
            label: formatMonth(m.month),
            value: m.count,
          }))}
        />
      </section>

      <section className="yt-section" aria-labelledby="apply-progress-title">
        <h2 className="yt-section__title" id="apply-progress-title">
          In progress
        </h2>
        <p className="yt-muted">Active applications that reached an OA or interview</p>
        {s.inProgress.length === 0 ? (
          <p>None right now.</p>
        ) : (
          <div
            className="apply-table-wrap"
            role="region"
            aria-labelledby="apply-progress-title"
            tabIndex={0}
          >
            <table className="apply-table">
              <thead>
                <tr>
                  <th scope="col">Firm</th>
                  <th scope="col">Position</th>
                  <th scope="col">Stage</th>
                  <th scope="col">Applied</th>
                  <th scope="col">Last update</th>
                </tr>
              </thead>
              <tbody>
                {s.inProgress.map((a, i) => (
                  <tr key={i}>
                    <th scope="row">{a.firm}</th>
                    <td>{a.position}</td>
                    <td>{latestStage(a)}</td>
                    <td>{a.applied ? formatDate(a.applied) : "—"}</td>
                    <td>{a.updated ? formatDate(a.updated) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
