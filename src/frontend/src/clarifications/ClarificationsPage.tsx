import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { controlClasses, Field } from "../components/Field";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { TextArea } from "../components/TextField";
import { contestsApi, type ContestDetails } from "../contests/contestsApi";
import { participationApi } from "../participation/participationApi";
import { RegistrationStatusNotice } from "../participation/ParticipationPanel";
import { contestProblemsApi } from "../problems/contestProblemsApi";
import { ClarificationItem } from "./ClarificationItem";
import { clarificationsApi, clarificationTextLimit, type Clarification } from "./clarificationsApi";
import { isClarificationLive, isUnread, useClarifications, useClarificationsSeen } from "./useClarifications";

export function ClarificationsPage() {
  const { contestId = "" } = useParams();
  const contest = useApiData(() => contestsApi.get(contestId), [contestId]);

  if (contest.state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (contest.state.status === "error") {
    return <LoadFailure error={contest.state.error} onRetry={contest.reload} notFoundTitle="Contest not found" />;
  }

  const data = contest.state.data;
  return (
    <section>
      <Link to={`/contests/${data.id}`} className="text-sm text-muted hover:text-action">
        {data.title}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Clarifications</h1>
      <p className="mt-1 max-w-prose text-sm text-muted">
        Ask the judges about a problem or the contest. Answers to your questions, public answers and announcements appear here and refresh
        every 30 seconds.
      </p>
      <ClarificationBoard contest={data} />
    </section>
  );
}

function ClarificationBoard({ contest }: { contest: ContestDetails }) {
  const { state, reload, replace } = useClarifications(contest.id, isClarificationLive(contest.phase));
  const { seenAt, markSeen } = useClarificationsSeen(contest.id);
  const [seenOnArrival] = useState(seenAt);
  const participation = useApiData(() => participationApi.get(contest.id), [contest.id]);

  useEffect(() => {
    if (state.status === "ready") {
      markSeen(state.data);
    }
  }, [state, markSeen]);

  return (
    <>
      {contest.phase === "Running" && participation.state.status === "ready" && participation.state.data.status === "Disqualified" && (
        <div className="mt-6 rounded-lg border border-danger/40 bg-surface p-4">
          <RegistrationStatusNotice participation={participation.state.data} />
        </div>
      )}
      {contest.phase === "Running" && !(participation.state.status === "ready" && participation.state.data.status === "Disqualified") && (
        <AskForm
          contestId={contest.id}
          onAsked={(asked) => replace(state.status === "ready" ? [asked, ...state.data] : [asked])}
        />
      )}
      {contest.phase !== "Running" && (
        <p className="mt-6 text-sm text-muted">
          {contest.phase === "Published" ? "You can send questions once the contest starts." : "Questions closed when the contest ended."}
        </p>
      )}
      <div className="mt-8">
        <h2 className="text-base font-semibold">Questions and announcements</h2>
        {state.status === "loading" && <LoadingState label="Loading clarifications" />}
        {state.status === "error" && (
          <div className="mt-3">
            <LoadFailure error={state.error} onRetry={reload} />
          </div>
        )}
        {state.status === "ready" && state.data.length === 0 && (
          <p className="mt-3 rounded-lg border border-dashed border-rule-strong px-4 py-8 text-center text-sm text-muted">
            No questions or announcements yet.
          </p>
        )}
        {state.status === "ready" && state.data.length > 0 && (
          <div className="mt-3 divide-y divide-rule card">
            {state.data.map((clarification) => (
              <ClarificationItem
                key={clarification.id}
                clarification={clarification}
                viewer="participant"
                isNew={isUnread(clarification, seenOnArrival)}
                askedBy={clarification.isMine && clarification.askedBy ? `Asked by ${clarification.askedBy}` : null}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function AskForm({ contestId, onAsked }: { contestId: string; onAsked: (clarification: Clarification) => void }) {
  const [searchParams] = useSearchParams();
  const problems = useApiData(() => contestProblemsApi.list(contestId), [contestId]);
  const [problemId, setProblemId] = useState(searchParams.get("problem") ?? "");
  const [question, setQuestion] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSent(false);
    const text = question.trim();
    const local = text === "" ? ["Write your question."] : text.length > clarificationTextLimit ? ["Use at most 2000 characters."] : [];
    setErrors(local);
    if (local.length > 0) {
      return;
    }

    setBusy(true);
    try {
      onAsked(await clarificationsApi.ask(contestId, problemId || null, text));
      setQuestion("");
      setSent(true);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Sending failed. Try again.");
      setErrors(apiError.fieldErrors.question ?? []);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} aria-labelledby="ask-heading" className="mt-6 max-w-3xl space-y-4 card p-4">
      <h2 id="ask-heading" className="text-base font-semibold">
        Ask the judges
      </h2>
      <Field label="Subject" className="max-w-xs">
        {(control) => (
          <select {...control} className={`${controlClasses(false)} h-10`} value={problemId} onChange={(event) => setProblemId(event.target.value)}>
            <option value="">General</option>
            {problems.state.status === "ready" &&
              problems.state.data.map((problem) => (
                <option key={problem.id} value={problem.id}>
                  {problem.label}. {problem.title}
                </option>
              ))}
          </select>
        )}
      </Field>
      <TextArea
        label="Question"
        hint="Only you (or your team) and the judges see your question unless the judges answer it for everyone. Up to 2000 characters."
        rows={4}
        value={question}
        errors={errors}
        onChange={(event) => setQuestion(event.target.value)}
      />
      {error && <Alert tone="error">{error}</Alert>}
      {sent && <Alert tone="success">Question sent. The judges' answer will appear below.</Alert>}
      <div className="flex justify-end">
        <Button type="submit" busy={busy}>
          {busy ? "Sending…" : "Send question"}
        </Button>
      </div>
    </form>
  );
}
