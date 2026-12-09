import { useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { Button, ButtonLink } from "../components/Button";
import { LoadingState } from "../components/LoadingState";
import { useAuth } from "./AuthContext";
import type { CurrentUser, Role } from "./authApi";

interface SignInRedirectState {
  afterSignIn?: boolean;
}

export function RequireAuth({ role, children }: { role?: Role; children: ReactNode }) {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === "loading") {
    return <LoadingState label="Checking your session" />;
  }

  if (state.status === "unavailable") {
    return null;
  }

  if (state.status === "anonymous") {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/sign-in?returnTo=${returnTo}`} replace />;
  }

  if (role && !state.user.roles.includes(role)) {
    if ((location.state as SignInRedirectState | null)?.afterSignIn) {
      return <Navigate to="/" replace />;
    }

    return <NoAccess user={state.user} role={role} />;
  }

  return children;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const [searchParams] = useSearchParams();

  if (state.status === "loading") {
    return <LoadingState label="Checking your session" />;
  }

  if (state.status === "unavailable") {
    return null;
  }

  if (state.status === "authenticated") {
    return <Navigate to={safeReturnTo(searchParams.get("returnTo"))} replace state={{ afterSignIn: true } satisfies SignInRedirectState} />;
  }

  return children;
}

function NoAccess({ user, role }: { user: CurrentUser; role: Role }) {
  const { signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const signedInAs = user.roles.includes("Organizer") ? "an organizer" : "a student";

  async function switchAccount() {
    setBusy(true);
    try {
      await signOut();
      navigate(`/sign-in?returnTo=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    } catch {
      setBusy(false);
    }
  }

  return (
    <section className="py-12">
      <h1 className="text-2xl font-semibold tracking-tight">You don't have access to this page</h1>
      <p className="mt-3 max-w-prose text-muted">
        This page is for {role === "Organizer" ? "organizers" : "students"}, and you're signed in as {user.fullName}, {signedInAs}. If you opened it from
        another account's link or tab, sign in with that account. If you think this is wrong, contact a club organizer.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <ButtonLink to="/" variant="secondary">
          Go to the home page
        </ButtonLink>
        <Button variant="secondary" busy={busy} onClick={switchAccount}>
          {busy ? "Signing out…" : "Sign in with another account"}
        </Button>
      </div>
    </section>
  );
}

export function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/";
  }

  return value;
}
