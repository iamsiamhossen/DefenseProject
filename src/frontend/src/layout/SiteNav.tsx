import {
  BookOpen,
  ChevronDown,
  Dumbbell,
  Eye,
  Gauge,
  History,
  LayoutDashboard,
  LogOut,
  Medal,
  Megaphone,
  Settings,
  Settings2,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import type { CurrentUser } from "../auth/authApi";
import { useAuth } from "../auth/AuthContext";
import { ButtonLink } from "../components/Button";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  activeUnder?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const contests: NavItem = { to: "/contests", label: "Contests", icon: Trophy, end: true };
const practice: NavItem = { to: "/practice", label: "Practice", icon: Dumbbell, activeUnder: "/organizer/practice/" };
const leaderboard: NavItem = { to: "/leaderboard", label: "Leaderboard", icon: Medal };
const notices: NavItem = { to: "/notices", label: "Notices", icon: Megaphone };
const blog: NavItem = { to: "/blog", label: "Blog", icon: BookOpen };

export const publicItems: NavItem[] = [contests, practice, notices, blog, leaderboard];

type Role = "visitor" | "student" | "organizer";

const groupsByRole: Record<Role, NavGroup[]> = {
  visitor: [
    { label: "Compete", items: [contests, practice, leaderboard] },
    { label: "Club", items: [notices, blog] },
  ],
  student: [
    { label: "Compete", items: [contests, { to: "/my-contests", label: "My contests", icon: History }, practice, leaderboard] },
    { label: "Club", items: [notices, blog] },
  ],
  organizer: [
    {
      label: "Organize",
      items: [
        { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
        { to: "/organizer/contests", label: "Contests", icon: Settings2 },
        { to: "/organizer/students", label: "Students", icon: Users },
        { to: "/organizer/judging", label: "Judging", icon: Gauge },
      ],
    },
    { label: "Club site", items: [practice, notices, blog, leaderboard] },
  ],
};

function roleOf(user: CurrentUser | null): Role {
  if (!user) {
    return "visitor";
  }

  return user.roles.includes("Organizer") ? "organizer" : user.roles.includes("Student") ? "student" : "visitor";
}

export function MainNav({ vertical = false }: { vertical?: boolean }) {
  const { state } = useAuth();
  const role = roleOf(state.status === "authenticated" ? state.user : null);
  const groups = groupsByRole[role];
  const iconClasses = `size-4 shrink-0 ${!vertical && role === "organizer" ? "hidden 2xl:block" : ""}`;
  const { pathname } = useLocation();

  const linkClasses = ({ isActive }: { isActive: boolean }) =>
    vertical
      ? `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium ${
          isActive ? "bg-action-soft text-action" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
        }`
      : `relative inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors xl:px-2 2xl:px-2.5 after:absolute after:inset-x-2 after:-bottom-[11px] after:h-0.5 after:rounded-full ${
          isActive ? "text-ink after:bg-action" : "text-muted after:bg-transparent hover:bg-surface-2 hover:text-ink"
        }`;

  return (
    <nav aria-label="Main" className={vertical ? "space-y-4" : "flex items-center"}>
      {groups.map((group, index) => (
        <div
          key={group.label}
          role="group"
          aria-label={group.label}
          className={vertical ? "" : `flex items-center gap-0.5 ${index > 0 ? "ml-2 border-l border-rule pl-2" : ""}`}
        >
          {vertical && <p className="px-2.5 pb-1.5 text-xs font-semibold text-muted">{group.label}</p>}
          <div className={vertical ? "grid gap-0.5" : "contents"}>
            {group.items.map(({ to, label, icon: Icon, end, activeUnder }) =>
              activeUnder && pathname.startsWith(activeUnder) ? (
                <Link key={to} to={to} aria-current="page" className={linkClasses({ isActive: true })}>
                  <Icon aria-hidden="true" className={iconClasses} />
                  {label}
                </Link>
              ) : (
                <NavLink key={to} to={to} end={end} className={linkClasses}>
                  <Icon aria-hidden="true" className={iconClasses} />
                  {label}
                </NavLink>
              ),
            )}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function AccountNav() {
  const { state } = useAuth();

  if (state.status === "loading" || state.status === "unavailable") {
    return null;
  }

  if (state.status === "anonymous") {
    return (
      <nav aria-label="Account" className="flex items-center gap-1.5">
        <NavLink to="/sign-in" className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-ink-soft hover:bg-surface-2 hover:text-ink">
          Sign in
        </NavLink>
        <ButtonLink to="/register" className="px-3">
          Create account
        </ButtonLink>
      </nav>
    );
  }

  return <AccountMenu user={state.user} />;
}

function AccountMenu({ user }: { user: CurrentUser }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const organizer = user.roles.includes("Organizer");

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function handleSignOut() {
    setSigningOut(true);
    setError(false);
    try {
      await signOut();
      navigate("/");
    } catch {
      setError(true);
    } finally {
      setSigningOut(false);
    }
  }

  const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-ink-soft hover:bg-surface-2 hover:text-ink";

  return (
    <nav ref={rootRef} aria-label="Account" className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Account menu for ${user.fullName}`}
        onClick={() => setOpen(!open)}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors ${
          open ? "bg-surface-2 text-ink" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
        }`}
      >
        <span aria-hidden="true" className="max-w-28 truncate sm:max-w-48">
          {user.fullName}
        </span>
        <ChevronDown aria-hidden="true" className={`size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div id={panelId} className="absolute top-full right-0 mt-2 w-64 rounded-xl border border-rule bg-surface p-1.5 shadow-lg">
          <Link to="/account" className="block rounded-lg px-3 py-2.5 hover:bg-surface-2">
            <span className="block truncate font-semibold text-ink">{user.fullName}</span>
            <span className="block truncate text-xs text-muted">{organizer ? "Organizer" : `Student${user.studentId ? `, ${user.studentId}` : ""}`}</span>
          </Link>
          <div className="my-1 border-t border-rule" />
          <Link to="/account" className={item}>
            <Settings aria-hidden="true" className="size-4" />
            Account settings
          </Link>
          {organizer && (
            <Link to="/?preview=student" className={item}>
              <Eye aria-hidden="true" className="size-4" />
              View public homepage
            </Link>
          )}
          <div className="my-1 border-t border-rule" />
          <button type="button" onClick={handleSignOut} disabled={signingOut} className={`${item} disabled:opacity-60`}>
            <LogOut aria-hidden="true" className="size-4" />
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
          {error && (
            <p role="alert" className="px-3 pt-1 pb-2 text-sm text-danger">
              Couldn't sign you out. Try again.
            </p>
          )}
        </div>
      )}
    </nav>
  );
}
