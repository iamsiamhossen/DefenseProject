import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { controlClasses, Field } from "../components/Field";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { TextArea, TextField } from "../components/TextField";
import { fieldLimits } from "../fieldLimits";
import { Statement } from "../statements/Statement";
import { blogApi, blogCategories, type BlogCategory, type BlogPost } from "./blogApi";

export function BlogPostFormPage() {
  const { postId } = useParams();
  return postId ? <EditPost postId={postId} /> : <PostForm />;
}

function EditPost({ postId }: { postId: string }) {
  const { state, reload } = useApiData(() => blogApi.get(postId), [postId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading post" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Post not found" />;
  }

  return <PostForm existing={state.data} />;
}

function PostForm({ existing }: { existing?: BlogPost }) {
  const navigate = useNavigate();
  const [values, setValues] = useState({
    title: existing?.title ?? "",
    summary: existing?.summary ?? "",
    category: existing?.category ?? ("Article" as BlogCategory),
    body: existing?.body ?? "",
  });
  const [previewing, setPreviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const cancelTo = existing ? `/blog/${existing.id}` : "/blog";

  const update = (field: "title" | "summary" | "body") => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const post = existing ? await blogApi.edit(existing.id, values) : await blogApi.publish(values);
      navigate(`/blog/${post.id}`, { state: { saved: existing ? "Post saved." : "Post published." } });
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Saving failed. Try again.");
      setFieldErrors(apiError.fieldErrors);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
      setSubmitting(false);
    }
  }

  return (
    <section>
      <Link to={cancelTo} className="text-sm text-muted hover:text-action">
        {existing ? existing.title : "Blog"}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{existing ? "Edit post" : "New post"}</h1>
      <p className="mt-1 text-sm text-muted">
        {existing ? "Changes appear immediately and the post is marked as edited." : "Posts are public as soon as they're published."}
      </p>
      {error && (
        <div className="mt-6">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-5 border-t border-rule pt-6">
        <div className="max-w-3xl space-y-5">
          <TextField label="Title" required maxLength={fieldLimits.blogTitle} value={values.title} onChange={update("title")} errors={fieldErrors.title} />
          <Field label="Category" errors={fieldErrors.category}>
            {(control) => (
              <select
                {...control}
                className={`${controlClasses((fieldErrors.category ?? []).length > 0)} h-10 sm:max-w-xs`}
                value={values.category}
                onChange={(event) => setValues((current) => ({ ...current, category: event.target.value as BlogCategory }))}
              >
                {blogCategories.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <TextArea
            label="Summary"
            hint="One or two sentences shown in the post list. Up to 300 characters."
            required
            rows={3}
            maxLength={fieldLimits.blogSummary}
            value={values.summary}
            onChange={update("summary")}
            errors={fieldErrors.summary}
          />
          <div>
            <TextArea
              label="Post"
              hint="Markdown: ## headings, **bold**, lists, links, tables and ``` code blocks. Inline math: $a + b$. Line breaks are kept. Up to 50,000 characters."
              required
              rows={18}
              maxLength={fieldLimits.blogBody}
              value={values.body}
              onChange={update("body")}
              errors={fieldErrors.body}
            />
            <Button variant="secondary" className="mt-3" aria-expanded={previewing} aria-controls="post-preview" onClick={() => setPreviewing(!previewing)}>
              {previewing ? "Hide preview" : "Show preview"}
            </Button>
            {previewing && (
              <div id="post-preview" aria-label="Post preview" role="region">
                {values.body.trim() ? <Statement text={values.body} /> : <p className="mt-3 text-muted">Write the post to see the preview.</p>}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-6">
          <Button type="submit" busy={submitting}>
            {submitting ? "Saving…" : existing ? "Save changes" : "Publish post"}
          </Button>
          <ButtonLink to={cancelTo} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </form>
    </section>
  );
}
