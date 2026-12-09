import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { ConfirmAction } from "../components/ConfirmAction";
import { controlClasses, Field } from "../components/Field";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { TextArea } from "../components/TextField";
import { organizerContestsApi, type ContestDetails } from "../contests/contestsApi";
import { problemsApi, type ProblemSummary } from "../problems/problemsApi";
import { ClarificationItem } from "./ClarificationItem";
import {
  clarificationRefreshMs,
  clarificationTextLimit,
  organizerClarificationsApi,
  type ClarificationAudience,
  type OrganizerClarification,
} from "./clarificationsApi";
import { isClarificationLive } from "./useClarifications";

const cannedAnswers = ["No comment.", "Yes.", "No.", "Please read the problem statement carefully."];

function textProblems(text: string, emptyMessage: string): string[] {
  if (text === "") {
    return [emptyMessage];
  }

  return text.length > clarificationTextLimit ? ["Use at most 2000 characters."] : [];
}

function failure(caught: unknown, fallback: string): ApiError {
  return caught instanceof ApiError ? caught : new ApiError(0, fallback);
}

export function OrganizerClarificationsPage() {
  const { contestId = "" } = useParams();
  const contest = useApiData(() => Promise.all([organizerContestsApi.get(contestId), problemsApi.list(contestId)]), [contestId]);

  if (contest.state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (contest.state.status === "error") {
    return <LoadFailure error={contest.state.error} onRetry={contest.reload} notFoundTitle="Contest not found" />;
  }

  const [{ contest: details }, problems] = contest.state.data;
  return (
    <section>
      <Link to={`/organizer/contests/${details.id}`} className="text-sm text-muted hover:text-action">
        {details.title}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Clarifications</h1>
      <Queue contest={details} problems={problems.filter((problem) => problem.type === "Internal")} />
    </section>
  );
}

function Queue({ contest, problems }: { contest: ContestDetails; problems: ProblemSummary[] }) {
  const { state, reload, replace } = useApiData(() => organizerClarificationsApi.list(contest.id), [contest.id]);
  const live = isClarificationLive(contest.phase);
  const refresh = () => organizerClarificationsApi.list(contest.id).then(replace, () => undefined);

  useEffect(() => {
    if (!live) {
      return;
    }

    const timer = setInterval(() => organizerClarificationsApi.list(contest.id).then(replace, () => undefined), clarificationRefreshMs);
    return () => clearInterval(timer);
  }, [live, contest.id, replace]);

  const open = state.status === "ready" ? state.data.filter((item) => item.clarification.status === "Open") : [];
  const closed = state.status === "ready" ? state.data.filter((item) => item.clarification.status !== "Open") : [];

  return (
    <>
      <p className="mt-1 text-sm text-muted tabular-nums">
        {state.status === "ready"
          ? `${open.length} waiting for an answer, ${closed.length} answered or closed. Refreshes every 30 seconds.`
          : "Questions from participants and your announcements."}
      </p>
      {live && <AnnouncementForm contestId={contest.id} problems={problems} onPosted={refresh} />}
      {state.status === "loading" && <LoadingState label="Loading clarifications" />}
      {state.status === "error" && (
        <div className="mt-4">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && (
        <>
          <QueueSection title="Waiting for an answer" empty="No questions are waiting.">
            {open.map((item) => (
              <OrganizerItem key={item.clarification.id} contestId={contest.id} item={item} onChanged={refresh} />
            ))}
          </QueueSection>
          <QueueSection title="Answered and closed" empty="Nothing answered yet.">
            {closed.map((item) => (
              <OrganizerItem key={item.clarification.id} contestId={contest.id} item={item} onChanged={refresh} />
            ))}
          </QueueSection>
        </>
      )}
    </>
  );
}

function QueueSection({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section className="mt-8">
      <h2 className="text-base font-semibold">{title}</h2>
      {children.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-rule-strong px-4 py-6 text-center text-sm text-muted">{empty}</p>
      ) : (
        <div className="mt-3 divide-y divide-rule card">{children}</div>
      )}
    </section>
  );
}

function OrganizerItem({ contestId, item, onChanged }: { contestId: string; item: OrganizerClarification; onChanged: () => void }) {
  const { clarification, participant, answeredBy } = item;
  const askedBy = participant && participant !== clarification.askedBy ? `${participant}, asked by ${clarification.askedBy}` : participant;
  return (
    <ClarificationItem clarification={clarification} viewer="organizer" askedBy={askedBy}>
      {clarification.status === "Open" ? (
        <AnswerForm contestId={contestId} clarificationId={clarification.id} onAnswered={onChanged} />
      ) : (
        answeredBy && <p className="mt-2 text-xs text-muted">{clarification.isAnnouncement ? `Posted by ${answeredBy}` : `Handled by ${answeredBy}`}</p>
      )}
    </ClarificationItem>
  );
}

function AnswerForm({ contestId, clarificationId, onAnswered }: { contestId: string; clarificationId: string; onAnswered: () => void }) {
  const audienceName = useId();
  const [answer, setAnswer] = useState("");
  const [audience, setAudience] = useState<ClarificationAudience>("Asker");
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"answer" | "dismiss" | null>(null);

  async function run(kind: "answer" | "dismiss", action: () => Promise<void>) {
    setError(null);
    setBusy(kind);
    try {
      await action();
      onAnswered();
    } catch (caught) {
      const apiError = failure(caught, "Saving failed. Try again.");
      setErrors(apiError.fieldErrors.answer ?? []);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
      setBusy(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = answer.trim();
    const local = textProblems(text, "Write an answer.");
    setErrors(local);
    if (local.length === 0) {
      void run("answer", () => organizerClarificationsApi.answer(contestId, clarificationId, text, audience));
    }
  }

  return (
    <form noValidate onSubmit={submit} className="mt-4 space-y-3 border-t border-rule pt-4">
      <div className="flex flex-wrap gap-2" aria-label="Standard answers" role="group">
        {cannedAnswers.map((text) => (
          <button
            key={text}
            type="button"
            onClick={() => setAnswer(text)}
            className="rounded-md border border-rule px-2.5 py-1 text-xs font-medium text-muted hover:border-muted hover:text-ink"
          >
            {text}
          </button>
        ))}
      </div>
      <TextArea label="Answer" rows={3} value={answer} errors={errors} onChange={(event) => setAnswer(event.target.value)} />
      <fieldset>
        <legend className="font-semibold">Who sees the answer</legend>
        <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-2">
          {(
            [
              ["Asker", "Only the asker"],
              ["AllParticipants", "All participants (the asker's name stays hidden)"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name={audienceName} value={value} checked={audience === value} onChange={() => setAudience(value)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ConfirmAction
          label="Close without answering"
          question="Close this question without an answer? The asker sees that it was closed."
          confirmLabel="Close question"
          cancelLabel="Keep open"
          busy={busy === "dismiss"}
          onConfirm={() => void run("dismiss", () => organizerClarificationsApi.dismiss(contestId, clarificationId))}
        />
        <Button type="submit" busy={busy === "answer"} disabled={busy === "dismiss"}>
          {busy === "answer" ? "Sending…" : "Send answer"}
        </Button>
      </div>
    </form>
  );
}

function AnnouncementForm({ contestId, problems, onPosted }: { contestId: string; problems: ProblemSummary[]; onPosted: () => void }) {
  const [problemId, setProblemId] = useState("");
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPosted(false);
    const value = text.trim();
    const local = textProblems(value, "Write the announcement.");
    setErrors(local);
    if (local.length > 0) {
      return;
    }

    setBusy(true);
    try {
      await organizerClarificationsApi.announce(contestId, problemId || null, value);
      setText("");
      setPosted(true);
      onPosted();
    } catch (caught) {
      const apiError = failure(caught, "Posting failed. Try again.");
      setErrors(apiError.fieldErrors.text ?? []);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} aria-labelledby="announce-heading" className="mt-6 max-w-3xl space-y-4 card p-4">
      <h2 id="announce-heading" className="text-base font-semibold">
        Post an announcement
      </h2>
      <Field label="Subject" className="max-w-xs">
        {(control) => (
          <select {...control} className={`${controlClasses(false)} h-10`} value={problemId} onChange={(event) => setProblemId(event.target.value)}>
            <option value="">General</option>
            {problems.map((problem) => (
              <option key={problem.id} value={problem.id}>
                {problem.label}. {problem.title}
              </option>
            ))}
          </select>
        )}
      </Field>
      <TextArea
        label="Announcement"
        hint="Every registered participant sees it straight away. Announcements can't be edited; post a new one to correct it."
        rows={3}
        value={text}
        errors={errors}
        onChange={(event) => setText(event.target.value)}
      />
      {error && <Alert tone="error">{error}</Alert>}
      {posted && <Alert tone="success">Announcement posted.</Alert>}
      <div className="flex justify-end">
        <Button type="submit" busy={busy}>
          {busy ? "Posting…" : "Post announcement"}
        </Button>
      </div>
    </form>
  );
}
