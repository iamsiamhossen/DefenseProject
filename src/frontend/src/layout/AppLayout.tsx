import { Globe, Landmark, MapPin, Menu, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, Outlet, ScrollRestoration, useLocation } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { PasswordChangeRequired } from "../auth/PasswordChangeRequired";
import { SessionUnavailable } from "../auth/SessionUnavailable";
import { LogoHorizontal, LogoMark } from "../components/Logo";
import { practiceRedirect } from "../organizer/problemOwner";
import { useInternalCopyTracking } from "../signals/useActivitySignals";
import { BackToTop } from "./BackToTop";
import { AccountNav, MainNav, publicItems } from "./SiteNav";
import { ThemeToggle } from "./ThemeToggle";

const pageContainer = "w-full px-4 sm:px-6 lg:px-8 2xl:px-12";

export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  useInternalCopyTracking();
  const { pathname, search } = useLocation();
  const { state } = useAuth();
  const mustChangePassword = state.status === "authenticated" && state.user.mustChangePassword;
  const practicePath = practiceRedirect(pathname);

  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="flex min-h-dvh flex-col">
      <ScrollRestoration />
      <a
        href="#main"
        className="sr-only z-[60] rounded-md bg-surface px-3 py-2 font-semibold focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header data-site-chrome className="sticky top-0 z-50 border-b border-rule bg-surface/85 backdrop-blur-md">
        <div className={`${pageContainer} flex h-14 items-center gap-6`}>
          <Link to="/" aria-label="CP CHAPTER, KYAU" className="group flex shrink-0 items-center">
            <span className="contents sm:hidden">
              <LogoMark className="size-7 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:group-hover:scale-105 motion-safe:group-focus-visible:scale-105" />
            </span>
            <span className="hidden sm:contents">
              <LogoHorizontal className="h-[34px] w-auto motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:group-hover:scale-105 motion-safe:group-focus-visible:scale-105" />
            </span>
          </Link>
          <div className="hidden h-full min-w-0 flex-1 items-center xl:flex">
            <MainNav />
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1 xl:ml-0">
            <ThemeToggle />
            <AccountNav />
            <button
              type="button"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              onClick={() => setMenuOpen(!menuOpen)}
              className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink xl:hidden"
            >
              {menuOpen ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div id="mobile-menu" className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-rule bg-surface px-4 py-4 sm:px-6 lg:px-8 2xl:px-12 xl:hidden">
            <MainNav vertical />
          </div>
        )}
      </header>
      <main id="main" tabIndex={-1} className={`${pageContainer} flex-1 py-8 outline-none`}>
        <SessionUnavailable />
        {mustChangePassword ? <PasswordChangeRequired /> : practicePath ? <Navigate to={{ pathname: practicePath, search }} replace /> : <Outlet />}
      </main>
      <SiteFooter />
      <BackToTop />
    </div>
  );
}

function SiteFooter() {
  const linkClasses = "rounded-sm text-muted transition-colors hover:text-ink";

  return (
    <footer data-site-chrome className="border-t border-rule bg-surface text-sm">
      <div className={`${pageContainer} grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.5fr]`}>
        <div className="max-w-sm">
          <p>
            <LogoHorizontal className="h-9 w-auto" />
            <span className="sr-only">CP CHAPTER, KYAU</span>
          </p>
          <p className="mt-3 text-muted">
            Contests, a problem Gym and a club leaderboard for KYAU programmers, run by the KYAU Programming Club.
          </p>
        </div>

        <nav aria-labelledby="footer-platform">
          <h2 id="footer-platform" className="font-bold text-ink">
            Platform
          </h2>
          <ul className="mt-3 space-y-2">
            {publicItems.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className={linkClasses}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section aria-labelledby="footer-institution" className="sm:col-span-2 lg:col-span-1">
          <h2 id="footer-institution" className="font-bold text-ink">
            Institution
          </h2>
          <ul className="mt-3 space-y-2.5 text-muted">
            <li className="flex gap-2.5">
              <Landmark aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                <span className="text-ink-soft">Department of Computer Science and Engineering</span>
                <br />
                Khwaja Yunus Ali University, established 2012
              </span>
            </li>
            <li className="flex gap-2.5">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <address className="not-italic">Enayetpur, Sirajganj, Bangladesh</address>
            </li>
            <li className="flex gap-2.5">
              <Globe aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <a href="https://kyau.edu.bd" target="_blank" rel="noopener noreferrer" className={linkClasses}>
                kyau.edu.bd<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          </ul>
        </section>
      </div>

      <div className="border-t border-rule bg-surface-2">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 pr-20 pl-4 text-sm sm:pr-24 sm:pl-6 lg:pl-8 2xl:pl-12">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <LogoMark className="size-5" />
            <p className="font-semibold text-ink-soft">© {new Date().getFullYear()} CP Chapter, KYAU</p>
            <span aria-hidden="true" className="hidden h-3.5 w-px bg-rule-strong sm:block" />
            <p className="text-muted">Developed for the KYAU Programming Club.</p>
          </div>
          <Link
            to="/privacy"
            className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface px-3 py-1 font-medium text-ink-soft transition-colors hover:border-action hover:text-action"
          >
            <ShieldCheck aria-hidden="true" className="size-3.5" />
            Privacy
          </Link>
        </div>
      </div>
    </footer>
  );
}
