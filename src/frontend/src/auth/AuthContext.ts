import { createContext, useContext } from "react";
import type { CurrentUser } from "./authApi";

export type AuthState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; user: CurrentUser }
  | { status: "unavailable"; message: string };

export interface AuthContextValue {
  state: AuthState;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => void;
  refresh: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }

  return value;
}
