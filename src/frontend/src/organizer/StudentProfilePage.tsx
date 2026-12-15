import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { ConfirmAction } from "../components/ConfirmAction";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { TextArea, TextField } from "../components/TextField";
import { formatDateTime } from "../contests/contestFormat";
import { fieldLimits, isDigitsOnly } from "../fieldLimits";
import { StudentProfileView } from "../students/StudentProfileView";
import { studentsApi, type StudentProfile } from "../students/studentsApi";

export function StudentProfilePage() {
  const { studentId = "" } = useParams();
  const { state, reload, replace } = useApiData(() => studentsApi.profile(studentId), [studentId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading student" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Student not found" />;
  }

  const profile = state.data;
  return (
    <section>
      <StudentProfileView
        profile={profile}
        context={
          <Link to="/organizer/students" className="text-sm text-muted hover:text-action">
            Students
          </Link>
        }
        notice={<ApprovalPanel key={profile.approvalStatus} profile={profile} onChanged={replace} />}
      />
      <AccountPanel key={`${profile.studentId}-${profile.disabledAt}`} profile={profile} onChanged={replace} />
      <TemporaryPasswordPanel profile={profile} />
      {profile.approvalStatus === "Rejected" && <DeletePanel profile={profile} />}
    </section>
  );
}

function DeletePanel({ profile }: { profile: StudentProfile }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await studentsApi.remove(profile.id);
      navigate("/organizer/students", { state: { deleted: `${profile.fullName}'s account was deleted.` } });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Deleting failed. Try again.");
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="delete-heading" className="mt-10 border-t border-rule pt-6">
      <h2 id="delete-heading" className="text-base font-semibold">
        Delete account
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Permanently removes this rejected account so the student ID can register again. Only possible when the student has no contest registrations or
        submissions.
      </p>
      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4">
        <ConfirmAction
          label="Delete account…"
          question={`Permanently delete ${profile.fullName}'s account? This can't be undone.`}
          confirmLabel="Delete permanently"
          cancelLabel="Keep account"
          busy={busy}
          onConfirm={remove}
        />
      </div>
    </section>
  );
}

function ApprovalPanel({ profile, onChanged }: { profile: StudentProfile; onChanged: (profile: StudentProfile) => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setBusy(true);
    setError(null);
    try {
      onChanged(await studentsApi.approve(profile.id));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Approving failed. Try again.");
      setBusy(false);
    }
  }

  if (profile.approvalStatus === "Approved") {
    return profile.approvalChangedAt ? (
      <p className="text-sm text-muted">Approved {formatDateTime(profile.approvalChangedAt)}.</p>
    ) : null;
  }

  return (
    <div className="card px-4 py-4">
      <h2 className="text-base font-semibold">{profile.approvalStatus === "Pending" ? "Review this account" : "Rejected account"}</h2>
      {profile.approvalStatus === "Pending" ? (
        <p className="mt-1 text-sm text-muted">
          Check that the student ID belongs to {profile.fullName}, for example against their ID card. Until approved they can't register, join a team or practise.
        </p>
      ) : (
        <p className="mt-1 text-sm">
          <span className="text-muted">
            Rejected{profile.approvalChangedAt ? ` ${formatDateTime(profile.approvalChangedAt)}` : ""}. Reason shown to the student:{" "}
          </span>
          {profile.approvalReason}
        </p>
      )}
      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {rejecting ? (
        <RejectForm profile={profile} onCancel={() => setRejecting(false)} onDone={onChanged} />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button busy={busy} onClick={approve}>
            {busy ? "Approving…" : "Approve"}
          </Button>
          {profile.approvalStatus === "Pending" && (
            <Button variant="secondary" disabled={busy} onClick={() => setRejecting(true)}>
              Reject
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function RejectForm({ profile, onCancel, onDone }: { profile: StudentProfile; onCancel: () => void; onDone: (profile: StudentProfile) => void }) {
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const text = reason.trim();
    const local =
      text === "" ? ["Enter the reason. The student sees it."] : text.length > fieldLimits.approvalReason ? [`Use at most ${fieldLimits.approvalReason} characters.`] : [];
    setErrors(local);
    if (local.length > 0) {
      return;
    }

    setBusy(true);
    try {
      onDone(await studentsApi.reject(profile.id, text));
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Rejecting failed. Try again.");
      setErrors(apiError.fieldErrors.reason ?? []);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} aria-label={`Reject ${profile.fullName}`} className="mt-4 max-w-2xl space-y-3">
      <TextArea
        label="Reason"
        hint={`Shown to the student on their profile. Up to ${fieldLimits.approvalReason} characters.`}
        rows={2}
        value={reason}
        errors={errors}
        onChange={(event) => setReason(event.target.value)}
      />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" busy={busy}>
          {busy ? "Rejecting…" : "Reject account"}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function AccountPanel({ profile, onChanged }: { profile: StudentProfile; onChanged: (profile: StudentProfile) => void }) {
  const [studentId, setStudentId] = useState(profile.studentId ?? "");
  const [idErrors, setIdErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function correct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const text = studentId.trim();
    const local = text === "" ? ["Enter the student ID."] : !isDigitsOnly(text) ? ["Enter the student ID using digits only."] : [];
    setIdErrors(local);
    if (local.length > 0) {
      return;
    }

    setSaving(true);
    try {
      onChanged(await studentsApi.correctStudentId(profile.id, text));
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Saving failed. Try again.");
      setIdErrors(apiError.fieldErrors.studentId ?? (Object.keys(apiError.fieldErrors).length > 0 ? [] : [apiError.message]));
      setSaving(false);
    }
  }

  async function toggle() {
    setToggling(true);
    setError(null);
    try {
      onChanged(await (profile.disabledAt ? studentsApi.enable(profile.id) : studentsApi.disable(profile.id)));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Saving failed. Try again.");
      setToggling(false);
    }
  }

  return (
    <section aria-labelledby="account-heading" className="mt-10 border-t border-rule pt-6">
      <h2 id="account-heading" className="text-base font-semibold">
        Account
      </h2>
      <form noValidate onSubmit={correct} aria-label="Correct the student ID" className="mt-3 flex max-w-2xl flex-wrap items-end gap-3">
        <TextField
          label="Student ID"
          hint="Correct a mistyped ID. The account keeps its contests, submissions and results; the student signs in with the new ID."
          className="min-w-64 flex-1"
          maxLength={fieldLimits.studentId}
          inputMode="numeric"
          spellCheck={false}
          value={studentId}
          errors={idErrors}
          onChange={(event) => setStudentId(event.target.value)}
        />
        <Button type="submit" variant="secondary" busy={saving} disabled={studentId.trim() === (profile.studentId ?? "")}>
          {saving ? "Saving…" : "Save student ID"}
        </Button>
      </form>
      <div className="mt-6 max-w-2xl">
        {profile.disabledAt ? (
          <>
            <p className="text-sm">
              <span className="font-semibold">Disabled {formatDateTime(profile.disabledAt)}.</span>{" "}
              <span className="text-muted">The student can't sign in or take part. Their contests, submissions and results are kept.</span>
            </p>
            <Button className="mt-3" busy={toggling} onClick={toggle}>
              {toggling ? "Enabling…" : "Enable account"}
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">
              Disabling signs the student out within a minute and blocks sign-in, registration and submissions. Their records are kept and you can enable the
              account again.
            </p>
            <div className="mt-3">
              <ConfirmAction
                label="Disable account"
                question={`Disable ${profile.fullName}'s account?`}
                confirmLabel="Disable account"
                cancelLabel="Keep enabled"
                busy={toggling}
                onConfirm={toggle}
              />
            </div>
          </>
        )}
        {error && (
          <div className="mt-3">
            <Alert tone="error">{error}</Alert>
          </div>
        )}
      </div>
    </section>
  );
}

function TemporaryPasswordPanel({ profile }: { profile: StudentProfile }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function issue() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      setPassword((await studentsApi.setTemporaryPassword(profile.id)).password);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Setting the temporary password failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(password!);
    setCopied(true);
  }

  return (
    <section aria-labelledby="reset-heading" className="mt-10 border-t border-rule pt-6">
      <h2 id="reset-heading" className="text-base font-semibold">
        Password reset
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        If the student forgot their password, confirm who they are, then set a temporary password and give it to them privately. They must choose their own
        password when they next sign in.
      </p>
      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {password ? (
        <div className="mt-4 max-w-md space-y-3">
          <TextField label="Temporary password" readOnly value={password} onFocus={(event) => event.target.select()} />
          <p className="text-sm text-muted">
            Shown only now. {profile.fullName}'s old password no longer works, and any open sessions end within a minute. Give this only to them, privately.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={copy}>
              Copy password
            </Button>
            <span role="status" className="text-sm text-success">
              {copied ? "Copied." : ""}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <ConfirmAction
            label="Set temporary password"
            question={`Replace ${profile.fullName}'s password with a temporary one? Their current password stops working immediately.`}
            confirmLabel="Yes, set temporary password"
            cancelLabel="Cancel"
            busy={busy}
            onConfirm={issue}
          />
        </div>
      )}
    </section>
  );
}
