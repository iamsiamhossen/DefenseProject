import { useState } from "react";
import { Button } from "../components/Button";
import { useAuth } from "./AuthContext";
import { ChangePasswordForm } from "./ChangePasswordForm";

export function PasswordChangeRequired() {
  const { refresh, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  async function leave() {
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <section aria-labelledby="password-change-heading" className="max-w-md py-4">
      <h1 id="password-change-heading" className="text-2xl font-semibold tracking-tight">
        Set a new password
      </h1>
      <p className="mt-2 text-muted">
        You signed in with a temporary password from a club organizer. Enter it as your current password, then choose your own to continue.
      </p>
      <div className="mt-6">
        <ChangePasswordForm onChanged={refresh} />
      </div>
      <Button variant="secondary" className="mt-6" busy={signingOut} onClick={leave}>
        {signingOut ? "Signing out…" : "Sign out"}
      </Button>
    </section>
  );
}
