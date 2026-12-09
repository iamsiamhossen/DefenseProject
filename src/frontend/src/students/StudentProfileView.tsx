import type { ReactNode } from "react";
import { Link } from "react-router";
import { Pill, type PillTone } from "../components/Pill";
import { formatDateTime } from "../contests/contestFormat";
import type { ContestHistoryItem } from "../history/historyApi";
import { acceptanceRate, type ApprovalStatus, type StudentProfile } from "./studentsApi";

const approval: Record<ApprovalStatus, { label: string; tone: PillTone }> = {
  Pending: { label: "Pending approval", tone: "limit" },
  Approved: { label: "Approved", tone: "success" },
  Rejected: { label: "Rejected", tone: "danger" },
};

export function ApprovalPill({ status }: { status: ApprovalStatus }) {
  return <Pill tone={approval[status].tone}>{approval[status].label}</Pill>;
}

export function DisabledPill() {
  return <Pill tone="danger">Disabled</Pill>;
}

export function StudentProfileView({ profile, context, notice }: { profile: StudentProfile; context?: ReactNode; notice?: ReactNode }) {
  const { stats } = profile;
  const details = [
    { term: "Student ID", value: profile.studentId, mono: true },
    { term: "Batch", value: profile.batch },
    { term: "Department", value: profile.department },
  ];

  return (
    <>
      {context}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{profile.fullName}</h1>
        <ApprovalPill status={profile.approvalStatus} />
        {profile.disabledAt && <DisabledPill />}
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        {details.map((detail) => (
          <div key={detail.term}>
            <dt className="text-xs text-muted">{detail.term}</dt>
            <dd className={`font-medium ${detail.mono ? "font-mono" : ""} ${detail.value ? "" : "text-muted"}`}>{detail.value || "Not set"}</dd>
          </div>
        ))}
      </dl>
      {notice && <div className="mt-5">{notice}</div>}

      <section aria-labelledby="stats-heading" className="mt-6">
        <h2 id="stats-heading" className="sr-only">
          Statistics
        </h2>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
          <Stat term="Contests participated" value={stats.contestsParticipated} />
          <Stat
            term="Problems solved"
            value={stats.problemsSolved}
            caption={stats.teamProblemsSolved > 0 ? `Plus ${stats.teamProblemsSolved} solved by teammates` : undefined}
          />
          <Stat term="Total submissions" value={stats.totalSubmissions} />
          <Stat
            term="Acceptance rate"
            value={acceptanceRate(stats)}
            caption={stats.judgedSubmissions > 0 ? `${stats.acceptedSubmissions} of ${stats.judgedSubmissions} judged` : "No judged submissions"}
          />
        </dl>
      </section>

      <section aria-labelledby="recent-heading" className="mt-8">
        <h2 id="recent-heading" className="text-base font-semibold">
          Recent contests
        </h2>
        {profile.recentContests.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-rule-strong px-4 py-6 text-center text-sm text-muted">
            No contests yet. Contests appear here once they start.
          </p>
        ) : (
          <RecentContests items={profile.recentContests} />
        )}
      </section>
    </>
  );
}

function Stat({ term, value, caption }: { term: string; value: number | string; caption?: string }) {
  return (
    <div className="bg-surface px-4 py-3">
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums">{value}</dd>
      {caption && <dd className="text-xs text-muted tabular-nums">{caption}</dd>}
    </div>
  );
}

const headCell = "px-4 py-2.5 font-medium";

function RecentContests({ items }: { items: ContestHistoryItem[] }) {
  return (
    <div className="relative mt-3 overflow-x-auto card">
      <table className="w-full text-left text-sm tabular-nums">
        <caption className="sr-only">Recent contests with rank and participation type</caption>
        <thead>
          <tr className="table-head border-b border-rule">
            <th scope="col" className={headCell}>Contest</th>
            <th scope="col" className={headCell}>Took part as</th>
            <th scope="col" className={`${headCell} text-right`}>Solved</th>
            <th scope="col" className={`${headCell} text-right`}>Rank</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {items.map((item) => (
            <tr key={item.contestId}>
              <td className="px-4 py-3">
                <Link to={`/contests/${item.contestId}`} className="font-semibold text-ink hover:text-action">
                  {item.title}
                </Link>
                <span className="mt-0.5 block text-xs text-muted">{formatDateTime(item.startsAt)}</span>
              </td>
              <td className="px-4 py-3">
                {item.team ? (
                  <>
                    Team
                    <span className="block text-xs text-muted">{item.team.name}</span>
                  </>
                ) : (
                  "Individual"
                )}
              </td>
              <td className="px-4 py-3 text-right">{item.result ? item.result.solvedCount : "–"}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <RankCell item={item} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RankCell({ item }: { item: ContestHistoryItem }) {
  if (item.result) {
    return item.result.rank === null ? (
      <span className="text-muted">Unranked</span>
    ) : (
      <>
        <span className="font-mono font-semibold">{item.result.rank}</span>
        <span className="text-muted"> / {item.result.participants}</span>
      </>
    );
  }

  if (item.status === "Disqualified") {
    return <span className="text-muted">Disqualified</span>;
  }

  return <span className="text-muted">{item.phase === "Running" ? "In progress" : "Not final yet"}</span>;
}
