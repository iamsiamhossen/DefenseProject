import type { ReactNode } from "react";
import { formatDateTime, formatDuration, localTimeZone, modeLabels, phaseLabels, registrationStatus } from "./contestFormat";
import type { ContestDetails } from "./contestsApi";

export function ContestDetailsView({
  contest,
  extraDetails = [],
  showRegistrationStatus = true,
}: {
  contest: ContestDetails;
  extraDetails?: { term: string; value: ReactNode }[];
  showRegistrationStatus?: boolean;
}) {
  const details: { term: string; value: ReactNode }[] = [
    { term: "Status", value: phaseLabels[contest.phase] },
    { term: "Participation", value: modeLabels[contest.mode] },
    { term: "Registration", value: `${formatDateTime(contest.registrationOpensAt)} to ${formatDateTime(contest.registrationClosesAt)}` },
    { term: "Starts", value: formatDateTime(contest.startsAt) },
    { term: "Duration", value: formatDuration(contest.durationMinutes) },
    { term: "Ends", value: formatDateTime(contest.endsAt) },
    { term: "Standings freeze", value: contest.freezeAt ? formatDateTime(contest.freezeAt) : "No freeze" },
    ...extraDetails,
  ];
  const beforeStart = contest.phase === "Draft" || contest.phase === "Published";

  return (
    <>
      {beforeStart && showRegistrationStatus && <p className="mt-2 text-sm font-medium">{registrationStatus(contest)}</p>}
      {contest.description && <p className="mt-3 max-w-prose whitespace-pre-line">{contest.description}</p>}
      <dl className="mt-4 grid gap-px overflow-hidden rounded-lg border border-rule bg-rule text-sm tabular-nums sm:grid-cols-2">
        {details.map((detail) => (
          <div key={detail.term} className="bg-surface px-4 py-3">
            <dt className="text-xs text-muted">{detail.term}</dt>
            <dd className="mt-0.5 font-medium">{detail.value}</dd>
          </div>
        ))}
        {details.length % 2 === 1 && <div aria-hidden="true" className="hidden bg-surface sm:block" />}
      </dl>
      <p className="mt-2 text-xs text-muted">Times are shown in your time zone ({localTimeZone()}).</p>
    </>
  );
}
