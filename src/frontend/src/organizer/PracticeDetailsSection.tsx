import { useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { difficulties, problemTags, tagOrder, type ProblemDifficulty, type ProblemTag } from "../problems/problemClassification";
import { problemsApi, type ProblemDetail } from "../problems/problemsApi";

export function PracticeDetailsSection({ contestId, problem }: { contestId: string; problem: ProblemDetail }) {
  const [difficulty, setDifficulty] = useState<ProblemDifficulty | null>(problem.difficulty);
  const [tags, setTags] = useState<ProblemTag[]>(problem.tags);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  function toggle(tag: ProblemTag) {
    setTags((current) => (current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag]));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await problemsApi.classify(contestId, problem.id, difficulty, tags);
      setMessage({ tone: "success", text: "Practice details saved." });
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof ApiError ? caught.message : "Saving failed. Try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="practice-details-heading" className="mt-10">
      <h2 id="practice-details-heading" className="text-xl font-bold">
        Practice details
      </h2>
      <p className="mt-2 max-w-prose text-muted">
        Shown on the Practice page to help students choose problems. You can change these at any time, even after the contest.
      </p>
      <form onSubmit={save} className="mt-4 max-w-3xl space-y-5 card px-4 py-4">
        <fieldset>
          <legend className="text-sm font-semibold">Difficulty</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {[null, ...difficulties].map((level) => (
              <label key={level ?? "none"} className="flex items-center gap-2">
                <input type="radio" name="difficulty" checked={difficulty === level} onChange={() => setDifficulty(level)} className="size-4 accent-action" />
                {level ?? "Not set"}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold">Tags</legend>
          <div className="mt-2 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {tagOrder.map((tag) => (
              <label key={tag} className="flex items-center gap-2">
                <input type="checkbox" checked={tags.includes(tag)} onChange={() => toggle(tag)} className="size-4 accent-action" />
                {problemTags[tag]}
              </label>
            ))}
          </div>
        </fieldset>
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <Button type="submit" busy={saving}>
          {saving ? "Saving…" : "Save practice details"}
        </Button>
      </form>
    </section>
  );
}
