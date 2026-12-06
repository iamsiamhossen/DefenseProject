import { ArrowLeft, BookOpenText, Minus, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { useAuth } from "../auth/AuthContext";
import { Alert } from "../components/Alert";
import { ButtonLink } from "../components/Button";
import { ConfirmAction } from "../components/ConfirmAction";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { Pill } from "../components/Pill";
import { formatDateTime } from "../contests/contestFormat";
import { blogApi, categoryLabel, type BlogPost } from "./blogApi";
import { ReadingArticle } from "./ReadingArticle";

const wordsPerMinute = 220;
const activeOffset = 0.25;

export const textSizes = [
  { label: "Small", value: "1rem" },
  { label: "Medium", value: "1.125rem" },
  { label: "Large", value: "1.25rem" },
] as const;

export const textSizeKey = "kyau-reading-size";

export function readingMinutes(body: string): number {
  const words = body.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / wordsPerMinute));
}

function storedSize(): number {
  const stored = Number(localStorage.getItem(textSizeKey) ?? "1");
  return Number.isInteger(stored) && stored >= 0 && stored < textSizes.length ? stored : 1;
}

export function BlogPostPage() {
  const { postId = "" } = useParams();
  const { state, reload } = useApiData(() => blogApi.get(postId), [postId]);
  const auth = useAuth().state;
  const isOrganizer = auth.status === "authenticated" && auth.user.roles.includes("Organizer");
  const saved = (useLocation().state as { saved?: string } | null)?.saved;

  if (state.status === "loading") {
    return <LoadingState label="Loading post" />;
  }

  if (state.status === "error") {
    return (
      <div className="max-w-3xl">
        <BackLink />
        <div className="mt-4">
          <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Post not found" />
        </div>
      </div>
    );
  }

  return <PostReader post={state.data} saved={saved} isOrganizer={isOrganizer} />;
}

function BackLink() {
  return (
    <Link to="/blog" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-action">
      <ArrowLeft aria-hidden="true" className="size-4" />
      All posts
    </Link>
  );
}

interface Section {
  id: string;
  text: string;
  level: number;
}

function PostReader({ post, saved, isOrganizer }: { post: BlogPost; saved?: string; isOrganizer: boolean }) {
  const articleRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(storedSize);
  const [focus, setFocus] = useState(false);
  const [sections, setSections] = useState<Section[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const progress = useReadingProgress(articleRef);

  useEffect(() => {
    localStorage.setItem(textSizeKey, String(size));
  }, [size]);

  useEffect(() => {
    const headings = [...(articleRef.current?.querySelectorAll<HTMLHeadingElement>("h2[id], h3[id]") ?? [])];
    setSections(headings.map((h) => ({ id: h.id, text: headingText(h), level: h.tagName === "H2" ? 2 : 3 })));
    if (headings.length === 0) {
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      const passed = headings.filter((h) => h.getBoundingClientRect().top <= Math.max(120, window.innerHeight * activeOffset));
      setActive((passed[passed.length - 1] ?? headings[0]!).id);
    };
    const schedule = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(update);
      }
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [post.body]);

  useEffect(() => {
    if (!focus) {
      return;
    }

    const root = document.documentElement;
    root.dataset.reading = "on";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFocus(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete root.dataset.reading;
      window.removeEventListener("keydown", onKey);
    };
  }, [focus]);

  return (
    <>
      <div aria-hidden="true" className="fixed inset-x-0 top-0 z-[60] h-[3px]">
        <div className="h-full origin-left bg-action" style={{ transform: `scaleX(${progress})` }} />
      </div>

      <div className={`grid justify-center gap-x-14 ${focus ? "" : "xl:grid-cols-[minmax(0,46rem)_15rem]"}`}>
        <article className="w-full max-w-[46rem] min-w-0">
          {focus ? (
            <div className="sticky top-3 z-10 flex justify-end">
              <button
                type="button"
                onClick={() => setFocus(false)}
                className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface px-3 py-1.5 text-sm font-medium text-ink-soft shadow-sm hover:text-action"
              >
                <X aria-hidden="true" className="size-4" />
                Exit reading mode
              </button>
            </div>
          ) : (
            <BackLink />
          )}

          <header className={focus ? "mt-2" : "mt-5"}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <Pill tone="action">{categoryLabel(post.category)}</Pill>
              <span>{readingMinutes(post.body)} min read</span>
            </div>
            <h1 className="display mt-3 text-3xl leading-tight text-balance sm:text-[2.6rem]">{post.title}</h1>
            <p className="mt-4 text-lg leading-relaxed text-ink-soft">{post.summary}</p>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-rule py-3">
              <p className="flex items-center gap-3 text-sm">
                <span aria-hidden="true" className="inline-flex size-9 items-center justify-center rounded-full bg-action-soft font-semibold text-action">
                  {initials(post.author)}
                </span>
                <span>
                  <span className="block font-semibold">{post.author}</span>
                  <span className="block text-muted tabular-nums">
                    {formatDateTime(post.publishedAt)}
                    {post.updatedAt && `, edited ${formatDateTime(post.updatedAt)}`}
                  </span>
                </span>
              </p>
              <ReaderControls size={size} onSize={setSize} focus={focus} onFocus={() => setFocus(true)} />
            </div>
          </header>

          {saved && (
            <div className="mt-6">
              <Alert tone="success">{saved}</Alert>
            </div>
          )}

          <div ref={articleRef} className="mt-8" style={{ fontSize: textSizes[size]!.value }}>
            <ReadingArticle text={post.body} />
          </div>

          <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-5 text-sm">
            <span className="text-muted">Thanks for reading.</span>
            <Link to="/blog" className="font-medium text-action hover:text-action-strong">
              More posts from the club
            </Link>
          </footer>
          {isOrganizer && !focus && <OrganizerActions postId={post.id} />}
        </article>

        {!focus && sections.length > 1 && (
          <nav aria-label="On this page" className="hidden xl:block">
            <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto pt-12">
              <p className="text-sm font-semibold">On this page</p>
              <ol className="mt-3 border-l border-rule text-sm">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      aria-current={active === section.id ? "location" : undefined}
                      className={`-ml-px block border-l-2 py-1 leading-snug ${section.level === 3 ? "pl-6" : "pl-3"} ${
                        active === section.id ? "border-action font-medium text-action" : "border-transparent text-muted hover:text-ink"
                      }`}
                    >
                      {section.text}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </nav>
        )}
      </div>
    </>
  );
}

function ReaderControls({ size, onSize, focus, onFocus }: { size: number; onSize: (size: number) => void; focus: boolean; onFocus: () => void }) {
  const control =
    "inline-flex size-8 items-center justify-center rounded-md text-ink-soft hover:bg-surface-3 hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent";

  return (
    <div className="flex items-center gap-2">
      <div role="group" aria-label="Text size" className="flex items-center rounded-lg border border-rule bg-surface">
        <button type="button" className={control} onClick={() => onSize(size - 1)} disabled={size === 0} aria-label="Smaller text">
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <span aria-live="polite" className="w-16 text-center text-xs font-medium text-muted">
          {textSizes[size]!.label}
        </span>
        <button type="button" className={control} onClick={() => onSize(size + 1)} disabled={size === textSizes.length - 1} aria-label="Larger text">
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
      {!focus && (
        <button
          type="button"
          onClick={onFocus}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rule bg-surface px-3 text-sm font-medium text-ink-soft hover:border-action hover:text-action"
        >
          <BookOpenText aria-hidden="true" className="size-4" />
          Reading mode
        </button>
      )}
    </div>
  );
}

function headingText(heading: HTMLElement): string {
  const copy = heading.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(".katex-mathml").forEach((node) => node.remove());
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

function useReadingProgress(ref: RefObject<HTMLElement | null>): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const element = ref.current;
      if (!element) {
        return;
      }

      const rect = element.getBoundingClientRect();
      const total = rect.height - window.innerHeight * 0.6;
      setProgress(total <= 0 ? 1 : Math.min(1, Math.max(0, -rect.top / total)));
    };
    const schedule = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(update);
      }
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [ref]);

  return progress;
}

function OrganizerActions({ postId }: { postId: string }) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await blogApi.remove(postId);
      navigate("/blog", { state: { saved: "Post deleted." } });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Deleting failed. Try again.");
      setDeleting(false);
    }
  }

  return (
    <div className="mt-8 space-y-4 border-t border-rule pt-6">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-start gap-3">
        <ButtonLink to={`/organizer/blog/${postId}/edit`} variant="secondary">
          Edit post
        </ButtonLink>
        <ConfirmAction
          label="Delete…"
          question="Delete this post? It can't be restored."
          confirmLabel="Delete post"
          cancelLabel="Keep post"
          busy={deleting}
          onConfirm={remove}
        />
      </div>
    </div>
  );
}
