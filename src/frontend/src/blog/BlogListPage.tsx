import { Link, useLocation, useSearchParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { useAuth } from "../auth/AuthContext";
import { Alert } from "../components/Alert";
import { ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { Pill } from "../components/Pill";
import { PublishedMeta } from "../components/PublishedMeta";
import { blogApi, blogCategories, categoryLabel } from "./blogApi";

export function BlogListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const category = blogCategories.find((option) => option.id === searchParams.get("category"))?.id;
  const { state, reload } = useApiData(() => blogApi.list(category), [category]);
  const auth = useAuth().state;
  const isOrganizer = auth.status === "authenticated" && auth.user.roles.includes("Organizer");
  const saved = (useLocation().state as { saved?: string } | null)?.saved;
  const filters = [{ id: undefined, label: "All" }, ...blogCategories];

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Blog</h1>
          <p className="mt-1 text-sm text-muted">Programming articles, tutorials and stories from the club.</p>
        </div>
        {isOrganizer && <ButtonLink to="/organizer/blog/new">New post</ButtonLink>}
      </div>
      {saved && (
        <div className="mt-6">
          <Alert tone="success">{saved}</Alert>
        </div>
      )}
      <div role="group" aria-label="Filter by category" className="mt-6 inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-rule bg-surface p-1 shadow-sm">
        {filters.map((option) => {
          const selected = option.id === category;
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={selected}
              onClick={() => setSearchParams(option.id ? { category: option.id } : {})}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${selected ? "bg-action text-on-action shadow-sm" : "text-muted hover:bg-ground hover:text-ink"}`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {state.status === "loading" && <LoadingState label="Loading posts" />}
      {state.status === "error" && (
        <div className="mt-6">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && state.data.length === 0 && (
        <p className="mt-6 rounded-md border border-dashed border-rule-strong px-4 py-8 text-center text-muted">
          {category ? `No ${categoryLabel(category).toLowerCase()} posts yet.` : "No posts yet."}
        </p>
      )}
      {state.status === "ready" && state.data.length > 0 && (
        <ol aria-label="Blog posts" className="mt-6 divide-y divide-rule card">
          {state.data.map((post) => (
            <li key={post.id} className="px-5 py-5 hover:bg-surface-2">
              <Pill tone="neutral">{categoryLabel(post.category)}</Pill>
              <h2 className="mt-2 text-base font-semibold">
                <Link to={`/blog/${post.id}`} className="hover:text-action">
                  {post.title}
                </Link>
              </h2>
              <p className="mt-1 max-w-prose">{post.summary}</p>
              <div className="mt-1">
                <PublishedMeta item={post} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
