import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { Pill, type PillTone } from "../components/Pill";
import { reveal } from "../components/reveal";
import { TextArea } from "../components/TextField";
import { formatDateTime } from "../contests/contestFormat";
import type { ContestDetails, ContestPhase } from "../contests/contestsApi";
import { formatAwayTime, participantReasonLimit, participantsApi, signalLabels, type Participant, type ParticipantAction, type ParticipantSignals, type RegistrationStatus } from "./participantsApi";
import { downloadCsv, participantsCsv } from "./participantsCsv";

const searchDelayMs = 300;

const statusTones: Record<RegistrationStatus, PillTone> = { Active: "success", Withdrawn: "neutral", Disqualified: "danger" };

const statusLabels: Record<RegistrationStatus, string> = { Active: "Registered", Withdrawn: "Withdrawn", Disqualified: "Disqualified" };

const actionLabels: Record<ParticipantAction, { button: string; confirm: string; busy: string; done: string }> = {
  withdraw: { button: "Withdraw…", confirm: "Withdraw registration", busy: "Withdrawing…", done: "withdrawn" },
  disqualify: { button: "Disqualify…", confirm: "Disqualify", busy: "Disqualifying…", done: "disqualified" },
  reinstate: { button: "Reinstate…", confirm: "Reinstate", busy: "Reinstating…", done: "reinstated" },
};

type Filter = "All" | RegistrationStatus;

const filters: Filter[] = ["All", "Active", "Withdrawn", "Disqualified"];

function availableAction(phase: ContestPhase, status: RegistrationStatus): ParticipantAction | null {
  if (phase === "Published") {
    return status === "Active" ? "withdraw" : status === "Withdrawn" ? "reinstate" : null;
  }

  if (phase === "Running" || phase === "Ended") {
    return status === "Active" ? "disqualify" : status === "Disqualified" ? "reinstate" : null;
  }

  return null;
}

function rulesHint(phase: ContestPhase): string {
  switch (phase) {
    case "Published":
      return "Before the contest starts you can withdraw a registration or reinstate a withdrawn one. A reason is required and recorded.";
    case "Running":
    case "Ended":
      return "Once the contest has started, registrations can't be withdrawn. Disqualify instead: the participant keeps read-only access and is listed unranked. A reason is required and recorded.";
    default:
      return "The final standings are published, so registrations can no longer be changed.";
  }
}

function activity(participant: Participant): string {
  if (participant.submissionCount === 0) {
    return "No submissions";
  }

  const submissions = participant.submissionCount === 1 ? "1 submission" : `${participant.submissionCount} submissions`;
  return `${submissions}, ${participant.solvedCount} solved`;
}

export function ParticipantsSection({ contest }: { contest: ContestDetails }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [message, setMessage] = useState<string | null>(null);
  const { state, reload, replace } = useApiData(() => participantsApi.list(contest.id, query), [contest.id, query]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), searchDelayMs);
    return () => clearTimeout(timer);
  }, [search]);

  const { hash } = useLocation();
  const sectionRef = useRef<HTMLElement>(null);
  const loaded = state.status === "ready";

  useEffect(() => {
    if (hash === "#participants" && loaded) {
      reveal(sectionRef.current);
    }
  }, [hash, loaded]);

  const all = state.status === "ready" ? state.data : [];
  const shown = filter === "All" ? all : all.filter((p) => p.status === filter);
  const noun = contest.mode === "Team" ? "team" : "student";

  async function changed(text: string) {
    setMessage(text);
    replace(await participantsApi.list(contest.id, query));
  }

  return (
    <section id="participants" ref={sectionRef} aria-labelledby="participants-heading" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="participants-heading" className="text-xl font-bold">
            Participants
          </h2>
          <p className="mt-1 max-w-prose text-sm text-muted">{rulesHint(contest.phase)}</p>
        </div>
        <Button
          variant="secondary"
          disabled={shown.length === 0}
          onClick={() => downloadCsv(`${contest.title.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "contest"}-participants.csv`, participantsCsv(shown))}
        >
          Download CSV
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Search participants"
          placeholder="Name or student ID"
          className="block w-full max-w-sm control px-3 py-1.75 text-sm placeholder:text-muted"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div role="group" aria-label="Filter by status" className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-rule bg-surface p-1 shadow-sm">
          {filters.map((value) => {
            const count = value === "All" ? all.length : all.filter((p) => p.status === value).length;
            const selected = filter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => setFilter(value)}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium ${selected ? "bg-action text-on-action shadow-sm" : "text-muted hover:bg-ground hover:text-ink"}`}
              >
                {value === "All" ? "All" : statusLabels[value]}
                <span className={`rounded-full px-1.5 text-xs tabular-nums ${selected ? "bg-action-strong" : "bg-ground"}`}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {message && (
        <div className="mt-4">
          <Alert tone="success">{message}</Alert>
        </div>
      )}

      <div className="mt-4">
        {state.status === "loading" && <LoadingState label="Loading participants" />}
        {state.status === "error" && <LoadFailure error={state.error} onRetry={reload} />}
        {state.status === "ready" && shown.length === 0 && (
          <p className="rounded-lg border border-dashed border-rule-strong px-4 py-8 text-center text-sm text-muted">
            {query.trim() ? `No ${noun}s match “${query.trim()}”.` : filter === "All" ? `No ${noun}s have registered yet.` : `No ${statusLabels[filter as RegistrationStatus].toLowerCase()} ${noun}s.`}
          </p>
        )}
        {state.status === "ready" && shown.length > 0 && (
          <div className="relative overflow-x-auto card">
            <table className="w-full min-w-[52rem] text-left text-sm tabular-nums">
              <caption className="sr-only">{contest.mode === "Team" ? "Registered teams" : "Registered students"}</caption>
              <thead>
                <tr className="table-head border-b border-rule">
                  <th scope="col" className="px-4 py-2.5 font-medium">{contest.mode === "Team" ? "Team" : "Student"}</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">{contest.mode === "Team" ? "Members" : "Student ID"}</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Activity</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Signals</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Registered</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {shown.map((participant) => (
                  <ParticipantRow key={participant.registrationId} contest={contest} participant={participant} onChanged={changed} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function ParticipantRow({ contest, participant, onChanged }: { contest: ContestDetails; participant: Participant; onChanged: (message: string) => Promise<void> }) {
  const action = availableAction(contest.phase, participant.status);
  const [open, setOpen] = useState(false);
  const leader = participant.members.find((m) => m.isLeader);

  return (
    <>
      <tr className="align-top">
        <th scope="row" className="px-4 py-3 text-left font-semibold">
          {participant.name}
        </th>
        <td className="px-4 py-3">
          {participant.teamId ? (
            <details>
              <summary className="cursor-pointer text-muted hover:text-ink">
                {leader ? `${leader.fullName} (leader)` : "No leader"}
                {participant.members.length > 1 && `, ${participant.members.length - 1} more`}
              </summary>
              <ul className="mt-2 space-y-1">
                {participant.members.map((member) => (
                  <li key={`${member.fullName}-${member.studentId}`}>
                    {member.fullName} <span className="text-muted">{member.studentId}</span>
                    {member.isLeader && <span className="ml-2 text-xs font-medium text-muted">Leader</span>}
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            <span className="whitespace-nowrap">{participant.studentId}</span>
          )}
        </td>
        <td className="px-4 py-3">
          <Pill tone={statusTones[participant.status]}>{statusLabels[participant.status]}</Pill>
          {participant.statusReason && participant.statusChangedAt && (
            <span className="mt-1 block max-w-xs text-xs text-muted">
              {participant.status === "Active" ? "Reinstated" : statusLabels[participant.status]} {formatDateTime(participant.statusChangedAt)}
              {participant.statusChangedBy && ` by ${participant.statusChangedBy}`}: {participant.statusReason}
            </span>
          )}
        </td>
        <td className="px-4 py-3 whitespace-nowrap">
          <Pill tone={participant.solvedCount > 0 ? "success" : participant.submissionCount > 0 ? "action" : "neutral"}>{activity(participant)}</Pill>
        </td>
        <td className="px-4 py-3 whitespace-nowrap">
          <SignalsCell signals={participant.signals} />
        </td>
        <td className="px-4 py-3 whitespace-nowrap text-muted">{formatDateTime(participant.registeredAt)}</td>
        <td className="px-4 py-3 text-right">
          {action && !open && (
            <Button variant="secondary" onClick={() => setOpen(true)}>
              {actionLabels[action].button}
            </Button>
          )}
        </td>
      </tr>
      {action && open && (
        <tr>
          <td colSpan={6} className="bg-ground/40 px-4 py-4">
            <ReasonForm
              contestId={contest.id}
              participant={participant}
              action={action}
              onCancel={() => setOpen(false)}
              onDone={async () => {
                setOpen(false);
                await onChanged(`${participant.name} was ${actionLabels[action].done}.`);
              }}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function ReasonForm({
  contestId,
  participant,
  action,
  onCancel,
  onDone,
}: {
  contestId: string;
  participant: Participant;
  action: ParticipantAction;
  onCancel: () => void;
  onDone: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const labels = actionLabels[action];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const text = reason.trim();
    const local = text === "" ? ["Enter the reason. It is recorded with the change."] : text.length > participantReasonLimit ? ["Use at most 500 characters."] : [];
    setErrors(local);
    if (local.length > 0) {
      return;
    }

    setBusy(true);
    try {
      await participantsApi.change(contestId, participant.registrationId, action, text);
      await onDone();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Saving failed. Try again.");
      setErrors(apiError.fieldErrors.reason ?? []);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
      setBusy(false);
    }
  }

  const consequence =
    action === "withdraw"
      ? `${participant.name} loses access to the contest. You can reinstate them until the contest starts.`
      : action === "disqualify"
        ? `${participant.name} can still read problems and their submissions but can't submit, run code or ask questions, and is listed unranked.`
        : `${participant.name} becomes an active participant again.`;

  return (
    <form noValidate onSubmit={submit} aria-label={`${labels.confirm} ${participant.name}`} className="max-w-2xl space-y-3">
      <p className="text-sm">{consequence}</p>
      <TextArea label="Reason" hint="Shown to the participant and kept with the registration. Up to 500 characters." rows={2} value={reason} errors={errors} onChange={(event) => setReason(event.target.value)} />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={action === "reinstate" ? "primary" : "danger"} busy={busy}>
          {busy ? labels.busy : labels.confirm}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function SignalsCell({ signals }: { signals: ParticipantSignals }) {
  const labels = signalLabels(signals);
  if (labels.length === 0) {
    return <span className="text-muted">–</span>;
  }

  const times = (count: number) => (count === 1 ? "once" : `${count} times`);
  const title = [
    signals.awayNow ? "Away from the contest window right now" : null,
    signals.windowLeaves > 0 ? `Left the contest window ${times(signals.windowLeaves)}, ${formatAwayTime(signals.windowAwaySeconds)} away in total` : null,
    signals.fullscreenExits > 0 ? `Left full screen ${times(signals.fullscreenExits)}` : null,
    signals.externalPastes > 0 ? `Pasted code copied from outside the site ${times(signals.externalPastes)}` : null,
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <span title={title} className="flex flex-wrap gap-1.5">
      {labels.map((label) => (
        <Pill key={label} tone={label === "Away now" ? "danger" : "limit"} live={label === "Away now"}>
          {label}
        </Pill>
      ))}
      <span className="sr-only">{title}</span>
    </span>
  );
}
