import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { PasswordField } from "../components/PasswordField";
import { TextField } from "../components/TextField";
import { authApi, type StudentRegistration } from "./authApi";
import { fieldLimits, isDigitsOnly, passwordRuleHint } from "../fieldLimits";

const emptyForm: StudentRegistration = { fullName: "", studentId: "", batch: "", department: "", password: "" };

export function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function update(field: keyof StudentRegistration) {
    return (event: { target: { value: string } }) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const studentId = form.studentId.trim();
    const batch = form.batch.trim();
    const local: FieldErrors = {};
    if (studentId !== "" && !isDigitsOnly(studentId)) {
      local.studentId = ["Enter your student ID using digits only."];
    }
    if (batch !== "" && !isDigitsOnly(batch)) {
      local.batch = ["Enter your batch using digits only."];
    }
    setFieldErrors(local);
    if (Object.keys(local).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const account = await authApi.register(form);
      navigate("/sign-in", { state: { registeredStudentId: account.studentId } });
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Creating the account failed. Try again.");
      const { "": formErrors, ...byField } = apiError.fieldErrors;
      setFieldErrors(byField);
      setError(formErrors?.join(" ") ?? (Object.keys(byField).length > 0 ? null : apiError.message));
      setSubmitting(false);
    }
  }

  return (
    <section className="card mx-auto max-w-md px-6 py-7 sm:mt-6 sm:px-8">
      <h1 className="text-2xl font-semibold tracking-tight">Create a student account</h1>
      <p className="mt-1 text-sm text-muted">
        You sign in with your student ID. An organizer checks and approves new accounts before you can take part in contests. Organizer accounts are set up by the club.
      </p>
      {error && (
        <div className="mt-6">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-5">
        <TextField
          label="Full name"
          autoComplete="name"
          required
          maxLength={fieldLimits.fullName}
          value={form.fullName}
          onChange={update("fullName")}
          errors={fieldErrors.fullName}
        />
        <TextField
          label="Student ID"
          hint="Your KYAU student ID in digits, used to sign in. Each ID can have only one account."
          autoComplete="username"
          inputMode="numeric"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={fieldLimits.studentId}
          value={form.studentId}
          onChange={update("studentId")}
          errors={fieldErrors.studentId}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Batch"
            hint="Digits only, for example 14."
            inputMode="numeric"
            required
            maxLength={fieldLimits.batch}
            value={form.batch}
            onChange={update("batch")}
            errors={fieldErrors.batch}
          />
          <TextField
            label="Department"
            hint="For example CSE."
            required
            maxLength={fieldLimits.department}
            value={form.department}
            onChange={update("department")}
            errors={fieldErrors.department}
          />
        </div>
        <PasswordField
          label="Password"
          autoComplete="new-password"
          hint={passwordRuleHint}
          required
          maxLength={fieldLimits.passwordMaximum}
          value={form.password}
          onChange={update("password")}
          errors={fieldErrors.password}
        />
        <Button type="submit" busy={submitting} className="w-full">
          {submitting ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted">
        Already have an account?{" "}
        <Link to="/sign-in" className="font-semibold text-action hover:text-action-strong">
          Sign in
        </Link>
      </p>
    </section>
  );
}
