import { useState, type FormEvent, type ReactNode } from "react";
import { useLocation } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { useApiData } from "../api/useApiData";
import { ApprovalNotice } from "../auth/AccountPage";
import { useAuth } from "../auth/AuthContext";
import { Alert } from "../components/Alert";
import { ClarificationsNotice } from "../clarifications/ClarificationsNotice";
import { isClarificationLive } from "../clarifications/useClarifications";
import { Button, ButtonLink } from "../components/Button";
import { ConfirmAction } from "../components/ConfirmAction";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { TextField } from "../components/TextField";
import { formatDateTime, registrationStatus } from "../contests/contestFormat";
import type { ContestDetails } from "../contests/contestsApi";
import { fieldLimits } from "../fieldLimits";
import { ContestProblemsSection } from "../problems/ContestProblemsSection";
import { participationApi, type MyParticipation, type MyTeam } from "./participationApi";

const maxTeamMembers = 3;

export function ParticipationPanel({ contest, withProblems = true }: { contest: ContestDetails; withProblems?: boolean }) {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === "anonymous") {
    if (contest.phase === "Finalized") {
      return (
        <PanelShell>
          <p className="text-muted">The final standings are published. Sign in with your student account to practise this contest's problems.</p>
          <ButtonLink to={`/sign-in?returnTo=${encodeURIComponent(location.pathname)}`} className="mt-4">
            Sign in to practise
          </ButtonLink>
        </PanelShell>
      );
    }

    if (!contest.isRegistrationOpen) {
      return null;
    }

    return (
      <PanelShell>
        <p className="text-muted">Sign in with your student account to register for this contest.</p>
        <ButtonLink to={`/sign-in?returnTo=${encodeURIComponent(location.pathname)}`} className="mt-4">
          Sign in to register
        </ButtonLink>
      </PanelShell>
    );
  }

  if (state.status !== "authenticated" || !state.user.roles.includes("Student")) {
    return null;
  }

  const { approvalStatus, approvalReason } = state.user;
  if (approvalStatus && approvalStatus !== "Approved" && (contest.isRegistrationOpen || contest.phase === "Finalized")) {
    return (
      <PanelShell>
        <ApprovalNotice profile={{ approvalStatus, approvalReason }} />
        <ButtonLink to="/account" variant="secondary" className="mt-4">
          View your profile
        </ButtonLink>
      </PanelShell>
    );
  }

  return <StudentParticipation contest={contest} userId={state.user.id} withProblems={withProblems} />;
}

function PanelShell({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="participation-heading" className="mt-8 max-w-3xl">
      <h2 id="participation-heading" className="text-base font-semibold">
        Your participation
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function useParticipationAction(onDone: (participation: MyParticipation) => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function run(name: string, action: () => Promise<MyParticipation>) {
    setBusy(name);
    setError(null);
    setFieldErrors({});
    try {
      onDone(await action());
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "That didn't work. Try again.");
      setFieldErrors(apiError.fieldErrors);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setBusy(null);
    }
  }

  return { run, busy, error, fieldErrors };
}

function StudentParticipation({ contest, userId, withProblems }: { contest: ContestDetails; userId: string; withProblems: boolean }) {
  const { state, reload, replace } = useApiData(() => participationApi.get(contest.id), [contest.id]);
  const action = useParticipationAction(replace);

  const ready = state.status === "ready";
  const participating = ready && state.data.kind !== "None" && state.data.status !== "Withdrawn";
  const showProblems = participating || (ready && contest.phase === "Finalized");
  const liveFirst = contest.phase === "Running" || contest.phase === "Ended";
  const notice = withProblems && participating && (
    <div className="mt-6 max-w-3xl">
      <ClarificationsNotice contestId={contest.id} live={isClarificationLive(contest.phase)} />
    </div>
  );
  const problems = withProblems && showProblems && <ContestProblemsSection contest={contest} />;

  return (
    <>
      {liveFirst && notice}
      {liveFirst && problems}
      <PanelShell>
        {state.status === "loading" && <LoadingState label="Loading your participation" />}
        {state.status === "error" && <LoadFailure error={state.error} onRetry={reload} />}
        {state.status === "ready" && (
          <>
            {action.error && (
              <div className="mb-4">
                <Alert tone="error">{action.error}</Alert>
              </div>
            )}
            {state.data.kind === "None" && <NotRegistered contest={contest} action={action} />}
            {state.data.status && state.data.status !== "Active" && <RegistrationStatusNotice participation={state.data} />}
            {state.data.kind === "Individual" && state.data.status !== "Withdrawn" && state.data.status !== "Disqualified" && (
              <IndividualRegistration contest={contest} participation={state.data} action={action} />
            )}
            {state.data.kind === "Team" && state.data.team && state.data.status !== "Withdrawn" && state.data.status !== "Disqualified" && (
              <TeamParticipation contest={contest} team={state.data.team} userId={userId} action={action} />
            )}
          </>
        )}
      </PanelShell>
      {!liveFirst && notice}
      {!liveFirst && problems}
    </>
  );
}

type Action = ReturnType<typeof useParticipationAction>;

function NotRegistered({ contest, action }: { contest: ContestDetails; action: Action }) {
  if (!contest.isRegistrationOpen) {
    return (
      <p className="text-muted">
        You aren't registered for this contest. {registrationStatus(contest)}.
      </p>
    );
  }

  if (contest.mode === "Individual") {
    return (
      <>
        <p className="text-muted">{registrationStatus(contest)}.</p>
        <Button className="mt-4" busy={action.busy === "register"} onClick={() => action.run("register", () => participationApi.register(contest.id))}>
          {action.busy === "register" ? "Registering…" : "Register"}
        </Button>
      </>
    );
  }

  return (
    <>
      <p className="text-muted">
        {registrationStatus(contest)}. Teams have one to three members, and you can be in one team per contest.
      </p>
      <div className="mt-6 grid gap-8 sm:grid-cols-2">
        <TeamForm
          title="Create a team"
          hint="You'll be the leader and get the invitation code."
          label="Team name"
          maxLength={fieldLimits.teamName}
          submitLabel="Create team"
          busyLabel="Creating…"
          busy={action.busy === "create"}
          errors={action.fieldErrors.name}
          onSubmit={(value) => action.run("create", () => participationApi.createTeam(contest.id, value))}
        />
        <TeamForm
          title="Join a team"
          hint="Ask your team leader for the invitation code."
          label="Invitation code"
          maxLength={fieldLimits.inviteCode}
          submitLabel="Join team"
          busyLabel="Joining…"
          busy={action.busy === "join"}
          errors={action.fieldErrors.inviteCode}
          onSubmit={(value) => action.run("join", () => participationApi.joinTeam(contest.id, value))}
        />
      </div>
    </>
  );
}

interface TeamFormProps {
  title: string;
  hint: string;
  label: string;
  maxLength: number;
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  errors?: string[];
  onSubmit: (value: string) => void;
}

function TeamForm({ title, hint, label, maxLength, submitLabel, busyLabel, busy, errors, onSubmit }: TeamFormProps) {
  const [value, setValue] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(value);
  }

  return (
    <form noValidate onSubmit={handleSubmit} aria-label={title}>
      <h3 className="font-bold">{title}</h3>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      <TextField label={label} className="mt-3" required maxLength={maxLength} value={value} onChange={(event) => setValue(event.target.value)} errors={errors} />
      <Button type="submit" className="mt-3" busy={busy}>
        {busy ? busyLabel : submitLabel}
      </Button>
    </form>
  );
}

export function RegistrationStatusNotice({ participation }: { participation: MyParticipation }) {
  const who = participation.kind === "Team" ? `Your team${participation.team ? `, ${participation.team.name},` : ""}` : "Your registration";
  return (
    <div role="status">
      <p className="font-semibold text-danger">
        {participation.status === "Withdrawn"
          ? `${who} was withdrawn by the organizers.`
          : `${who} was disqualified by the organizers. You can still read the problems and your submissions, but you can't submit, run code or ask questions.`}
      </p>
      {participation.statusReason && <p className="mt-1 text-sm">Reason: {participation.statusReason}</p>}
    </div>
  );
}

function IndividualRegistration({ contest, participation, action }: { contest: ContestDetails; participation: MyParticipation; action: Action }) {
  return (
    <>
      <p className="font-semibold">You're registered for this contest.</p>
      {participation.registeredAt && <p className="mt-1 text-sm text-muted">Registered {formatDateTime(participation.registeredAt)}</p>}
      {contest.isRegistrationOpen ? (
        <div className="mt-4">
          <ConfirmAction
            label="Withdraw…"
            question="Withdraw your registration?"
            confirmLabel={action.busy === "withdraw" ? "Withdrawing…" : "Withdraw registration"}
            cancelLabel="Stay registered"
            busy={action.busy === "withdraw"}
            onConfirm={() => action.run("withdraw", () => participationApi.withdraw(contest.id))}
          />
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">Registration has closed, so your registration can no longer be withdrawn.</p>
      )}
    </>
  );
}

function TeamParticipation({ contest, team, userId, action }: { contest: ContestDetails; team: MyTeam; userId: string; action: Action }) {
  const open = contest.isRegistrationOpen;
  const placesLeft = maxTeamMembers - team.members.length;

  return (
    <>
      <h3 className="text-lg font-bold">{team.name}</h3>
      <ul className="mt-3 divide-y divide-rule card" aria-label="Team members">
        {team.members.map((member) => (
          <li key={member.userId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span>
              <span className="font-semibold">{member.fullName}</span>
              {member.userId === userId && <span className="text-muted"> (you)</span>}
              {member.isLeader && <span className="ml-2 text-sm text-muted">Leader</span>}
            </span>
            {open && team.isLeader && !member.isLeader && (
              <span className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  busy={action.busy === `lead-${member.userId}`}
                  onClick={() => action.run(`lead-${member.userId}`, () => participationApi.transferLeadership(contest.id, member.userId))}
                >
                  Make leader
                </Button>
                <ConfirmAction
                  label="Remove…"
                  question={`Remove ${member.fullName} from the team?`}
                  confirmLabel="Remove member"
                  cancelLabel="Keep"
                  busy={action.busy === `remove-${member.userId}`}
                  onConfirm={() => action.run(`remove-${member.userId}`, () => participationApi.removeMember(contest.id, member.userId))}
                />
              </span>
            )}
          </li>
        ))}
      </ul>

      {!open && <p className="mt-4 text-muted">Team membership is locked because registration has closed.</p>}

      {open && team.isLeader && team.inviteCode && (
        <InviteCode code={team.inviteCode} placesLeft={placesLeft} />
      )}

      {open && (
        <div className="mt-6 space-y-4">
          {team.isLeader ? (
            <>
              {team.members.length > 1 && (
                <p className="text-sm text-muted">To leave the team, make another member the leader first.</p>
              )}
              <ConfirmAction
                label="Disband team…"
                question="Disband the team? This removes the team and its registration for every member."
                confirmLabel={action.busy === "disband" ? "Disbanding…" : "Disband team"}
                cancelLabel="Keep team"
                busy={action.busy === "disband"}
                onConfirm={() => action.run("disband", () => participationApi.disband(contest.id))}
              />
            </>
          ) : (
            <ConfirmAction
              label="Leave team…"
              question="Leave this team?"
              confirmLabel={action.busy === "leave" ? "Leaving…" : "Leave team"}
              cancelLabel="Stay"
              busy={action.busy === "leave"}
              onConfirm={() => action.run("leave", () => participationApi.leave(contest.id))}
            />
          )}
        </div>
      )}
    </>
  );
}

function InviteCode({ code, placesLeft }: { code: string; placesLeft: number }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mt-6 card px-4 py-4">
      <p className="text-sm text-muted">Invitation code (only you can see it)</p>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <code className="font-mono text-xl font-bold tracking-wider">{code}</code>
        {placesLeft > 0 && (
          <Button variant="secondary" onClick={copy}>
            {copied ? "Copied" : "Copy code"}
          </Button>
        )}
      </div>
      <p className="mt-2 text-sm text-muted" role="status">
        {placesLeft > 0
          ? `Share it with teammates. ${placesLeft === 1 ? "1 place" : `${placesLeft} places`} left.`
          : "The team is full."}
      </p>
    </div>
  );
}
