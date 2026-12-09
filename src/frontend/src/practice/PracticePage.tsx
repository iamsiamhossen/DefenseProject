import { useState } from "react";
import { Plus } from "lucide-react";
import { Link, useLocation } from "react-router";
import { useApiData } from "../api/useApiData";
import { useAuth } from "../auth/AuthContext";
import { Alert } from "../components/Alert";
import { ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { progressLabel } from "../problems/problemProgress";
import { difficulties, difficultyClasses, formatAcceptance, problemTags, tagOrder, type ProblemDifficulty, type ProblemTag } from "../problems/problemClassification";
import { organizerProblemsPath, practiceProblemsPath } from "../organizer/problemOwner";
import { practiceApi, type PracticeProblem } from "./practiceApi";

type StatusFilter = "all" | "unsolved" | "solved";

const statusFilters: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unsolved", label: "Unsolved" },
  { id: "solved", label: "Solved" },
];

export function PracticePage() {
  const { state, reload } = useApiData(() => practiceApi.list(), []);
  const auth = useAuth().state;
  const roles = auth.status === "authenticated" ? auth.user.roles : [];
  const isStudent = roles.includes("Student");
  const isOrganizer = roles.includes("Organizer");
  const [query, setQuery] = useState("");
  const [contestId, setContestId] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [difficulty, setDifficulty] = useState<ProblemDifficulty | "">("");
  const [tag, setTag] = useState<ProblemTag | "">("");
  const saved = (useLocation().state as { saved?: string } | null)?.saved;

  const problems = state.status === "ready" ? state.data : [];
  const contests = [...new Map(problems.map((p) => [p.contestId, p.contestTitle])).entries()];
  const search = query.trim().toLowerCase();
  const shown = problems.filter(
    (p) =>
      (!search || p.title.toLowerCase().includes(search) || p.contestTitle.toLowerCase().includes(search)) &&
      (!contestId || p.contestId === contestId) &&
      (!difficulty || p.difficulty === difficulty) &&
      (!tag || p.tags.includes(tag)) &&
      (status === "all" || (status === "solved") === (p.solved ?? false)),
  );
  const solvedCount = problems.filter((p) => p.solved).length;
  const usedTags = tagOrder.filter((t) => problems.some((p) => p.tags.includes(t)));

  function problemLink(problem: PracticeProblem): string {
    return isOrganizer
      ? `${organizerProblemsPath(problem.contestId)}/${problem.id}`
      : `/contests/${problem.contestId}/problems/${problem.id}`;
  }

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Practice problems</h1>
        {isOrganizer && (
          <ButtonLink to={`${practiceProblemsPath}/new/internal`}>
            <Plus aria-hidden="true" />
            Add practice problem
          </ButtonLink>
        )}
      </div>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Problems added by the club's organizers, plus every problem from contests with published final standings. Practice submissions
        are judged like contest submissions but never change any standings.
        {state.status === "ready" && isStudent && problems.length > 0 && <span className="tabular-nums"> You've solved {solvedCount} of {problems.length}.</span>}
      </p>
      {saved && (
        <div className="mt-4 max-w-2xl">
          <Alert tone="success">{saved}</Alert>
        </div>
      )}
      {auth.status === "anonymous" && (
        <p className="mt-2 text-sm">
          <Link to="/sign-in" className="font-medium text-action hover:text-action-strong">
            Sign in
          </Link>{" "}
          with a student account to solve these problems.
        </p>
      )}

      {state.status === "loading" && <LoadingState label="Loading practice problems" />}
      {state.status === "error" && (
        <div className="mt-6">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && problems.length === 0 && (
        <p className="mt-6 max-w-3xl rounded-md border border-dashed border-rule-strong px-4 py-8 text-center text-muted">
          {isOrganizer ? "Add a practice problem, or publish a contest's final standings to add its problems here." : "No practice problems yet. Check back soon."}
        </p>
      )}
      {state.status === "ready" && problems.length > 0 && (
        <>
          <div className="mt-6 flex flex-wrap items-end gap-3">
            {isStudent && (
              <div role="group" aria-label="Filter by status" className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-rule bg-surface p-1 shadow-sm">
                {statusFilters.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={option.id === status}
                    onClick={() => setStatus(option.id)}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium ${option.id === status ? "bg-action text-on-action shadow-sm" : "text-muted hover:bg-ground hover:text-ink"}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
            <div className="ml-auto grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:flex-wrap">
              <label className="flex-1 sm:flex-none">
                <span className="sr-only">Source</span>
                <select
                  value={contestId}
                  onChange={(event) => setContestId(event.target.value)}
                  className="block h-10 w-full control py-1.75 pr-8 pl-3 text-sm sm:w-56"
                >
                  <option value="">All sources</option>
                  {contests.map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex-1 sm:flex-none">
                <span className="sr-only">Difficulty</span>
                <select
                  value={difficulty}
                  onChange={(event) => setDifficulty(event.target.value as ProblemDifficulty | "")}
                  className="block h-10 w-full control py-1.75 pr-8 pl-3 text-sm sm:w-40"
                >
                  <option value="">All difficulties</option>
                  {difficulties.map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </label>
              {usedTags.length > 0 && (
                <label className="flex-1 sm:flex-none">
                  <span className="sr-only">Tag</span>
                  <select
                    value={tag}
                    onChange={(event) => setTag(event.target.value as ProblemTag | "")}
                    className="block h-10 w-full control py-1.75 pr-8 pl-3 text-sm sm:w-48"
                  >
                    <option value="">All tags</option>
                    {usedTags.map((option) => (
                      <option key={option} value={option}>
                        {problemTags[option]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="relative col-span-2 w-full sm:w-64">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  type="search"
                  aria-label="Search by problem or source"
                  placeholder="Problem or source"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="block w-full control py-1.75 pr-3 pl-9 text-sm placeholder:text-muted"
                />
              </div>
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="mt-4 rounded-md border border-dashed border-rule-strong px-4 py-8 text-center text-muted">No problems match these filters.</p>
          ) : (
            <div className="mt-4 overflow-x-auto card">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Practice problems</caption>
                <thead className="table-head border-b border-rule">
                  <tr>
                    <th scope="col" className="w-full px-4 py-2 font-medium">Problem</th>
                    <th scope="col" className="px-4 py-2 font-medium whitespace-nowrap">Difficulty</th>
                    <th scope="col" className="px-4 py-2 font-medium whitespace-nowrap">Tags</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium whitespace-nowrap">Acceptance</th>
                    {isStudent && <th scope="col" className="px-4 py-2 font-medium whitespace-nowrap">Your status</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {shown.map((problem) => (
                    <tr key={problem.id}>
                      <th scope="row" className="px-4 py-2.5 text-left font-normal">
                        <Link to={problemLink(problem)} className="font-semibold text-ink hover:text-action">
                          {problem.title}
                        </Link>
                        <span className="block text-xs text-muted">{problem.contestTitle}</span>
                      </th>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {problem.difficulty ? (
                          <span className={`font-semibold ${difficultyClasses[problem.difficulty]}`}>{problem.difficulty}</span>
                        ) : (
                          <span className="text-muted">–</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {problem.tags.length === 0 ? (
                          <span className="text-muted">–</span>
                        ) : (
                          <ul className="flex min-w-48 flex-wrap gap-1" aria-label="Tags">
                            {problem.tags.map((item) => (
                              <li key={item} className="rounded-md bg-surface-3 px-1.5 py-0.5 text-xs whitespace-nowrap text-ink-soft">
                                {problemTags[item]}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">{formatAcceptance(problem.acceptedSubmissions, problem.judgedSubmissions)}</td>
                      {isStudent && (
                        <td className={`px-4 py-2.5 whitespace-nowrap tabular-nums ${problem.solved ? "font-semibold text-success" : "text-muted"}`}>
                          {progressLabel(problem.attempts ? { solved: problem.solved ?? false, attempts: problem.attempts } : undefined)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
