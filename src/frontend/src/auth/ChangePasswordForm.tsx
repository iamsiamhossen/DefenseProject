import { useState, type FormEvent } from "react";
import { ApiError, type FieldErrors } from "../api/client";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { TextField } from "../components/TextField";
import { fieldLimits, passwordRuleHint } from "../fieldLimits";
import { authApi } from "./authApi";

const empty = { currentPassword: "", newPassword: "", confirmPassword: "" };

export function ChangePasswordForm({ onChanged }: { onChanged?: () => Promise<void> | void }) {
  const [values, setValues] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function update(field: keyof typeof empty) {
    return (event: { target: { value: string } }) => setValues((current) => ({ ...current, [field]: event.target.value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDone(false);
    setError(null);
    const local: FieldErrors = {};
    if (!values.currentPassword) {
      local.currentPassword = ["Enter your current password."];
    }

    if (!values.newPassword) {
      local.newPassword = ["Enter a new password."];
    } else if (values.newPassword !== values.confirmPassword) {
      local.confirmPassword = ["The new passwords don't match."];
    }

    setFieldErrors(local);
    if (Object.keys(local).length > 0) {
      return;
    }

    setBusy(true);
    try {
      await authApi.changePassword(values.currentPassword, values.newPassword);
      setValues(empty);
      setDone(true);
      await onChanged?.();
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Changing the password failed. Try again.");
      setFieldErrors(apiError.fieldErrors);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} aria-label="Change password" className="max-w-md space-y-4">
      {done && <Alert tone="success">Password changed. Other devices signed in to this account are signed out within a minute.</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        value={values.currentPassword}
        errors={fieldErrors.currentPassword}
        onChange={update("currentPassword")}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        hint={passwordRuleHint}
        maxLength={fieldLimits.passwordMaximum}
        value={values.newPassword}
        errors={fieldErrors.newPassword}
        onChange={update("newPassword")}
      />
      <TextField
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        maxLength={fieldLimits.passwordMaximum}
        value={values.confirmPassword}
        errors={fieldErrors.confirmPassword}
        onChange={update("confirmPassword")}
      />
      <Button type="submit" variant="secondary" busy={busy}>
        {busy ? "Changing…" : "Change password"}
      </Button>
    </form>
  );
}
