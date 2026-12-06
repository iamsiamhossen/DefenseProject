import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { useApiData } from "../api/useApiData";
import { ChangePasswordForm } from "../auth/ChangePasswordForm";
import { useAuth } from "../auth/AuthContext";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { Pill } from "../components/Pill";
import { TextField } from "../components/TextField";
import { fieldLimits } from "../fieldLimits";
import { organizerProfileApi, type OrganizerProfile, type OrganizerTeamMember } from "./organizerProfileApi";

export function OrganizerAccountPage() {
  const { state, reload, replace } = useApiData(() => organizerProfileApi.get(), []);

  if (state.status === "loading") {
    return <LoadingState label="Loading your profile" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} />;
  }

  const profile = state.data;
  return (
    <section className="max-w-5xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{profile.fullName}</h1>
        <Pill tone="action">Organizer</Pill>
      </div>
      <p className="mt-1 text-sm text-muted">{[profile.designation, profile.department].filter(Boolean).join(", ") || "Add your club role and department below."}</p>

      <Activity profile={profile} />

      <Section id="details" title="Profile details" description="Your name, club role and department are shown to other organizers. Your phone number is visible to organizers only.">
        <DetailsEditor profile={profile} onSaved={replace} />
      </Section>

      <Section id="password" title="Password" description="Change the password you sign in with.">
        <ChangePasswordForm />
      </Section>

      <Section id="team" title="Organizer team" description="Everyone who can manage contests and students.">
        <Team key={[profile.fullName, profile.designation, profile.department, profile.phone].join("|")} currentId={profile.id} />
      </Section>
    </section>
  );
}

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="mt-10 grid gap-4 border-t border-rule pt-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <div>
        <h2 id={`${id}-heading`} className="text-base font-semibold">
          {title}
        </h2>
        <p className="mt-1 text-sm text-muted">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function Activity({ profile }: { profile: OrganizerProfile }) {
  const { activity } = profile;
  return (
    <section aria-labelledby="activity-heading" className="mt-6 space-y-4">
      <h2 id="activity-heading" className="sr-only">
        Activity
      </h2>
      <div>
        <h3 className="text-xs font-medium text-muted">Platform now</h3>
        <dl className="mt-1.5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
          <Stat term="Running contests" value={activity.contests.running} />
          <Stat term="Upcoming contests" value={activity.contests.upcoming} />
          <Stat term="Drafts" value={activity.contests.draft} />
          <Stat
            term="Students awaiting approval"
            value={activity.pendingStudents}
            link={activity.pendingStudents > 0 ? { to: "/organizer/students?status=Pending", label: "Review" } : undefined}
          />
        </dl>
      </div>
      <div>
        <h3 className="text-xs font-medium text-muted">Your actions</h3>
        <dl className="mt-1.5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-5">
          <Stat term="Clarifications answered" value={activity.clarificationsAnswered} />
          <Stat term="Students reviewed" value={activity.studentsReviewed} />
          <Stat term="Registrations withdrawn or disqualified" value={activity.participantActions} />
          <Stat term="Submissions cancelled" value={activity.submissionsCancelled} />
          <Stat term="Accounts disabled" value={activity.accountsDisabled} className="col-span-2 sm:col-span-1" />
        </dl>
      </div>
    </section>
  );
}

function Stat({ term, value, link, className = "" }: { term: string; value: number; link?: { to: string; label: string }; className?: string }) {
  return (
    <div className={`bg-surface px-4 py-3 ${className}`}>
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="mt-1 flex items-baseline gap-3">
        <span className="font-mono text-2xl font-semibold tabular-nums">{value}</span>
        {link && (
          <Link to={link.to} className="text-sm font-medium text-action hover:text-action-strong">
            {link.label}
          </Link>
        )}
      </dd>
    </div>
  );
}

function DetailsEditor({ profile, onSaved }: { profile: OrganizerProfile; onSaved: (profile: OrganizerProfile) => void }) {
  const { refresh } = useAuth();
  const [editing, setEditing] = useState(false);
  const initial = { fullName: profile.fullName, designation: profile.designation ?? "", department: profile.department ?? "", phone: profile.phone ?? "" };
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function update(field: keyof typeof initial) {
    return (event: { target: { value: string } }) => setValues((current) => ({ ...current, [field]: event.target.value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    if (!values.fullName.trim()) {
      setFieldErrors({ fullName: ["Enter your full name."] });
      return;
    }

    setBusy(true);
    setFieldErrors({});
    try {
      const next = await organizerProfileApi.update(values);
      onSaved(next);
      setEditing(false);
      setSaved(true);
      await refresh().catch(() => undefined);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Saving failed. Try again.");
      setFieldErrors(apiError.fieldErrors);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    const rows = [
      { term: "Full name", value: profile.fullName },
      { term: "Email", value: profile.email, note: "Used to sign in. Ask the club to change it." },
      { term: "Club role", value: profile.designation },
      { term: "Department", value: profile.department },
      { term: "Phone", value: profile.phone },
    ];
    return (
      <div className="max-w-2xl">
        {saved && (
          <div className="mb-4">
            <Alert tone="success">Profile saved.</Alert>
          </div>
        )}
        <dl className="divide-y divide-rule card text-sm">
          {rows.map((row) => (
            <div key={row.term} className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr]">
              <dt className="text-muted">{row.term}</dt>
              <dd className="min-w-0">
                <span className={`break-words ${row.value ? "font-medium" : "text-muted"}`}>{row.value || "Not set"}</span>
                {row.note && <span className="mt-0.5 block text-xs text-muted">{row.note}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <Button
          variant="secondary"
          className="mt-4"
          onClick={() => {
            setValues(initial);
            setFieldErrors({});
            setSaved(false);
            setEditing(true);
          }}
        >
          Edit details
        </Button>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={submit} aria-label="Edit profile details" className="max-w-2xl space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <TextField label="Full name" required maxLength={fieldLimits.fullName} value={values.fullName} errors={fieldErrors.fullName} onChange={update("fullName")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Club role"
          hint="Optional. For example Contest coordinator."
          maxLength={fieldLimits.designation}
          value={values.designation}
          errors={fieldErrors.designation}
          onChange={update("designation")}
        />
        <TextField
          label="Department"
          hint="Optional. For example CSE."
          maxLength={fieldLimits.department}
          value={values.department}
          errors={fieldErrors.department}
          onChange={update("department")}
        />
      </div>
      <TextField
        label="Phone"
        hint="Optional. Visible to organizers only."
        type="tel"
        autoComplete="tel"
        maxLength={fieldLimits.phone}
        value={values.phone}
        errors={fieldErrors.phone}
        onChange={update("phone")}
        className="sm:max-w-xs"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>
          {busy ? "Saving…" : "Save details"}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Team({ currentId }: { currentId: string }) {
  const { state, reload } = useApiData(() => organizerProfileApi.team(), []);

  if (state.status === "loading") {
    return <LoadingState label="Loading organizers" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} />;
  }

  return (
    <div className="relative overflow-x-auto card">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <caption className="sr-only">Organizers</caption>
        <thead>
          <tr className="table-head border-b border-rule">
            <th scope="col" className="px-4 py-2.5 font-medium">Name</th>
            <th scope="col" className="px-4 py-2.5 font-medium">Club role</th>
            <th scope="col" className="px-4 py-2.5 font-medium">Department</th>
            <th scope="col" className="px-4 py-2.5 font-medium">Contact</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {state.data.map((member: OrganizerTeamMember) => (
            <tr key={member.id}>
              <td className="px-4 py-3 font-semibold">
                {member.fullName}
                {member.id === currentId && <span className="ml-2 text-xs font-normal text-muted">You</span>}
              </td>
              <td className={`px-4 py-3 ${member.designation ? "" : "text-muted"}`}>{member.designation || "–"}</td>
              <td className={`px-4 py-3 ${member.department ? "" : "text-muted"}`}>{member.department || "–"}</td>
              <td className="px-4 py-3">
                {member.email && (
                  <a href={`mailto:${member.email}`} className="block text-action hover:text-action-strong">
                    {member.email}
                  </a>
                )}
                {member.phone && <span className="block text-muted tabular-nums">{member.phone}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
