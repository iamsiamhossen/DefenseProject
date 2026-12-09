import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { FieldErrors as FieldErrorList } from "../components/Field";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { StatusPage } from "../components/StatusPage";
import { TextArea, TextField } from "../components/TextField";
import {
  contestTimeZoneLabel,
  formatDhakaDateTime,
  formatDuration,
  fromDhakaInput,
  modeLabels,
  parseWallTime,
  toDhakaInput,
} from "../contests/contestFormat";
import { dateTimeFormatError, DateTimeField } from "../contests/DateTimeField";
import { organizerContestsApi, type ContestDetails, type ContestMode } from "../contests/contestsApi";
import { fieldLimits } from "../fieldLimits";
import { standardRules } from "../contests/ContestRules";
import { ScheduleTimeline } from "./ScheduleTimeline";

interface FormValues {
  title: string;
  description: string;
  rules: string;
  mode: ContestMode;
  registrationOpensAt: string;
  registrationClosesAt: string;
  startsAt: string;
  durationMinutes: string;
  freezeAt: string;
}

const emptyValues: FormValues = {
  title: "",
  description: "",
  rules: "",
  mode: "Individual",
  registrationOpensAt: "",
  registrationClosesAt: "",
  startsAt: "",
  durationMinutes: "300",
  freezeAt: "",
};

const timeFields = ["registrationOpensAt", "registrationClosesAt", "startsAt", "freezeAt"] as const;

export function ContestFormPage() {
  const { contestId } = useParams();
  if (!contestId) {
    return <ContestForm />;
  }

  return <EditContestForm contestId={contestId} />;
}

function EditContestForm({ contestId }: { contestId: string }) {
  const { state, reload } = useApiData(() => organizerContestsApi.get(contestId), [contestId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Contest not found" />;
  }

  const { contest } = state.data;
  if (contest.phase !== "Draft" && contest.phase !== "Published") {
    return <StatusPage title="This contest can no longer be edited" message="A contest's settings are locked once it starts." />;
  }

  return <ContestForm existing={contest} />;
}

function toValues(contest: ContestDetails): FormValues {
  return {
    title: contest.title,
    description: contest.description,
    rules: contest.rules,
    mode: contest.mode,
    registrationOpensAt: toDhakaInput(contest.registrationOpensAt),
    registrationClosesAt: toDhakaInput(contest.registrationClosesAt),
    startsAt: toDhakaInput(contest.startsAt),
    durationMinutes: String(contest.durationMinutes),
    freezeAt: toDhakaInput(contest.freezeAt),
  };
}

function ContestForm({ existing }: { existing?: ContestDetails }) {
  const navigate = useNavigate();
  const [values, setValues] = useState<FormValues>(existing ? toValues(existing) : emptyValues);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [loadedAt] = useState(() => Date.now());

  function update(field: keyof FormValues) {
    return (event: { target: { value: string } }) => setValues((current) => ({ ...current, [field]: event.target.value }));
  }

  function setTime(field: (typeof timeFields)[number]) {
    return (value: string) => setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const malformed = timeFields.filter((field) => values[field].trim() !== "" && !parseWallTime(values[field]));
    if (malformed.length > 0) {
      setError(null);
      setFieldErrors(Object.fromEntries(malformed.map((field) => [field, [dateTimeFormatError]])));
      return;
    }

    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    const input = {
      title: values.title,
      description: values.description,
      rules: values.rules,
      mode: values.mode,
      registrationOpensAt: fromDhakaInput(values.registrationOpensAt),
      registrationClosesAt: fromDhakaInput(values.registrationClosesAt),
      startsAt: fromDhakaInput(values.startsAt),
      durationMinutes: Number.parseInt(values.durationMinutes, 10) || 0,
      freezeAt: fromDhakaInput(values.freezeAt),
    };

    try {
      const saved = existing
        ? await organizerContestsApi.update(existing.id, input)
        : await organizerContestsApi.create(input);
      navigate(`/organizer/contests/${saved.contest.id}`, {
        state: { saved: existing ? "Changes saved." : "Contest created as a draft." },
      });
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Saving failed. Try again.");
      const { "": formErrors, ...byField } = apiError.fieldErrors;
      setFieldErrors(byField);
      setError(formErrors?.join(" ") ?? (Object.keys(byField).length > 0 ? null : apiError.message));
      setSubmitting(false);
    }
  }

  const cancelTo = existing ? `/organizer/contests/${existing.id}` : "/organizer/contests";
  const passed = (iso: string | null | undefined) => Boolean(iso) && new Date(iso!).getTime() <= loadedAt;
  const lockedHint = "This time has passed and can't be changed.";
  const startsAt = fromDhakaInput(values.startsAt);
  const duration = Number.parseInt(values.durationMinutes, 10);
  const endsAt = startsAt && duration > 0 ? new Date(Date.parse(startsAt) + duration * 60_000).toISOString() : null;
  const closesLocked = passed(existing?.registrationClosesAt);
  const lastHourFreeze = endsAt && duration > 60 ? toDhakaInput(new Date(Date.parse(endsAt) - 60 * 60_000).toISOString()) : null;

  return (
    <section>
      <Link to={cancelTo} className="text-sm text-muted hover:text-action">
        {existing ? existing.title : "Manage contests"}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{existing ? "Edit contest" : "Create contest"}</h1>
      <p className="mt-1 text-sm text-muted">
        {existing?.phase === "Published"
          ? "This contest is published. Times that have already passed can't be changed."
          : "New contests start as drafts. Only organizers can see a draft."}
      </p>
      {error && (
        <div className="mt-6">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <form noValidate onSubmit={handleSubmit} className="mt-6 border-t border-rule">
        <FormSection id="details" title="Details" description="The title and description appear on the public contest page.">
          <TextField
            label="Title"
            required
            maxLength={fieldLimits.contestTitle}
            value={values.title}
            onChange={update("title")}
            errors={fieldErrors.title}
          />
          <TextArea
            label="Description"
            hint="Optional. Eligibility, prizes or anything else participants should know."
            value={values.description}
            onChange={update("description")}
            errors={fieldErrors.description}
          />
        </FormSection>

        <FormSection id="rules" title="Rules" description="Every contest shows the standard rules below. Add anything that applies only to this contest.">
          <StandardRulesPreview mode={values.mode} hasFreeze={values.freezeAt !== ""} />
          <TextArea
            label="Additional rules"
            hint={`Optional. Shown under the standard rules. Up to ${fieldLimits.contestRules.toLocaleString()} characters.`}
            maxLength={fieldLimits.contestRules}
            value={values.rules}
            onChange={update("rules")}
            errors={fieldErrors.rules}
          />
        </FormSection>

        <FormSection id="participation" title="Participation" description="Can't be changed once anyone has registered.">
          <ModeField value={values.mode} onChange={(mode) => setValues((current) => ({ ...current, mode }))} errors={fieldErrors.mode} />
        </FormSection>

        <FormSection
          id="schedule"
          title="Schedule"
          description={`All times are ${contestTimeZoneLabel}, whatever your device's time zone. Registration must close no later than the start.`}
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <DateTimeField
              label="Registration opens"
              required
              disabled={passed(existing?.registrationOpensAt)}
              hint={passed(existing?.registrationOpensAt) ? lockedHint : undefined}
              value={values.registrationOpensAt}
              onChange={setTime("registrationOpensAt")}
              errors={fieldErrors.registrationOpensAt}
            />
            <DateTimeField
              label="Registration closes"
              required
              disabled={passed(existing?.registrationClosesAt)}
              hint={passed(existing?.registrationClosesAt) ? lockedHint : undefined}
              value={values.registrationClosesAt}
              onChange={setTime("registrationClosesAt")}
              errors={fieldErrors.registrationClosesAt}
              shortcuts={
                closesLocked ? undefined : (
                  <Shortcut disabled={!startsAt || fromDhakaInput(values.registrationClosesAt) === startsAt} onClick={() => startsAt && setTime("registrationClosesAt")(toDhakaInput(startsAt))}>
                    Close at contest start
                  </Shortcut>
                )
              }
            />
            <DateTimeField
              label="Contest starts"
              required
              value={values.startsAt}
              onChange={setTime("startsAt")}
              errors={fieldErrors.startsAt}
            />
            <div>
              <TextField
                label="Duration (minutes)"
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={values.durationMinutes}
                onChange={update("durationMinutes")}
                errors={fieldErrors.durationMinutes}
              />
              <div role="group" aria-label="Duration presets" className="mt-2 flex flex-wrap gap-1.5">
                {durationPresets.map((minutes) => (
                  <Shortcut key={minutes} pressed={duration === minutes} onClick={() => setValues((current) => ({ ...current, durationMinutes: String(minutes) }))}>
                    {formatDuration(minutes)}
                  </Shortcut>
                ))}
              </div>
              {endsAt && (
                <p className="mt-1 text-sm text-muted tabular-nums">
                  Ends {formatDhakaDateTime(endsAt)} ({formatDuration(duration)})
                </p>
              )}
            </div>
            <DateTimeField
              label="Freeze standings at"
              hint="Optional. Must fall strictly between the start and the end."
              clearable
              value={values.freezeAt}
              onChange={setTime("freezeAt")}
              errors={fieldErrors.freezeAt}
              shortcuts={
                <Shortcut disabled={!lastHourFreeze || fromDhakaInput(values.freezeAt) === fromDhakaInput(lastHourFreeze)} onClick={() => lastHourFreeze && setTime("freezeAt")(lastHourFreeze)}>
                  Freeze for the last hour
                </Shortcut>
              }
            />
          </div>
          <ScheduleTimeline
            registrationOpensAt={fromDhakaInput(values.registrationOpensAt)}
            registrationClosesAt={fromDhakaInput(values.registrationClosesAt)}
            startsAt={startsAt}
            endsAt={endsAt}
            freezeAt={fromDhakaInput(values.freezeAt)}
          />
        </FormSection>

        <div className="flex flex-wrap items-center gap-3 pt-6">
          <Button type="submit" busy={submitting}>
            {submitting ? "Saving…" : existing ? "Save changes" : "Create contest"}
          </Button>
          <ButtonLink to={cancelTo} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </form>
    </section>
  );
}

const durationPresets = [60, 120, 180, 240, 300];

function Shortcut({ pressed, disabled, onClick, children }: { pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-md border px-2 py-0.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        pressed ? "border-action bg-action-soft text-action" : "border-rule-strong bg-surface text-ink-soft hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}

function FormSection({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="grid gap-4 border-b border-rule py-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <div>
        <h2 id={`${id}-heading`} className="text-base font-semibold">
          {title}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{description}</p>
      </div>
      <div className="min-w-0 max-w-3xl space-y-5">{children}</div>
    </section>
  );
}

const modeDescriptions: Record<ContestMode, string> = {
  Individual: "Each student registers and competes alone.",
  Team: "Students register as a team of one to three and share one scoreboard row.",
};

function ModeField({ value, onChange, errors = [] }: { value: ContestMode; onChange: (mode: ContestMode) => void; errors?: string[] }) {
  const modes: ContestMode[] = ["Individual", "Team"];
  return (
    <fieldset aria-describedby={errors.length > 0 ? "mode-errors" : undefined}>
      <legend className="sr-only">Participation</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {modes.map((mode) => (
          <label
            key={mode}
            className={`flex cursor-pointer gap-3 rounded-md border bg-surface p-3.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-action ${
              value === mode ? "border-action ring-1 ring-action" : "border-rule hover:border-muted"
            }`}
          >
            <input
              type="radio"
              name="mode"
              value={mode}
              checked={value === mode}
              onChange={() => onChange(mode)}
              aria-labelledby={`mode-${mode}`}
              aria-describedby={`mode-${mode}-description`}
              className="mt-0.5 size-4 shrink-0 accent-action focus-visible:outline-none"
            />
            <span>
              <span id={`mode-${mode}`} className="block text-sm font-semibold">
                {modeLabels[mode]}
              </span>
              <span id={`mode-${mode}-description`} className="mt-0.5 block text-sm text-muted">
                {modeDescriptions[mode]}
              </span>
            </span>
          </label>
        ))}
      </div>
      <FieldErrorList id="mode-errors" errors={errors} />
    </fieldset>
  );
}

function StandardRulesPreview({ mode, hasFreeze }: { mode: ContestMode; hasFreeze: boolean }) {
  return (
    <details className="rounded-lg border border-rule bg-surface-2 px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">Standard rules</summary>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-muted">
        {standardRules(mode, hasFreeze).map((rule) => (
          <li key={rule} className="max-w-prose">{rule}</li>
        ))}
      </ol>
    </details>
  );
}
