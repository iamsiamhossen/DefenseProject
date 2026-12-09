import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { PasswordField } from "../components/PasswordField";
import { TextField } from "../components/TextField";
import { useAuth } from "./AuthContext";
import { fieldLimits } from "../fieldLimits";

interface SignInLocationState {
  registeredStudentId?: string;
}

export function SignInPage() {
  const { signIn } = useAuth();
  const registeredStudentId = (useLocation().state as SignInLocationState | null)?.registeredStudentId;
  const [identifier, setIdentifier] = useState(registeredStudentId ?? "");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      await signIn(identifier, password);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Signing in failed. Try again.");
      setFieldErrors(apiError.fieldErrors);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
      setSubmitting(false);
    }
  }

  return (
    <section className="card mx-auto max-w-md px-6 py-7 sm:mt-6 sm:px-8">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <div className="mt-6 space-y-4">
        {registeredStudentId && (
          <Alert tone="success">Your account is created. Sign in with your student ID; an organizer approves new accounts before you can take part in contests.</Alert>
        )}
        {error && <Alert tone="error">{error}</Alert>}
      </div>
      <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-5">
        <TextField
          label="Student ID or organizer email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={fieldLimits.email}
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          errors={fieldErrors.identifier}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          errors={fieldErrors.password}
        />
        <Button type="submit" busy={submitting} className="w-full">
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted">Forgot your password? Ask a club organizer for a temporary password.</p>
      <p className="mt-2 text-sm text-muted">
        New to the club?{" "}
        <Link to="/register" className="font-semibold text-action hover:text-action-strong">
          Create a student account
        </Link>
      </p>
    </section>
  );
}
