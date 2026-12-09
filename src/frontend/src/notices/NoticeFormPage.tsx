import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { TextArea, TextField } from "../components/TextField";
import { fieldLimits } from "../fieldLimits";
import { Statement } from "../statements/Statement";
import { noticesApi, type Notice } from "./noticesApi";

export function NoticeFormPage() {
  const { noticeId } = useParams();
  return noticeId ? <EditNotice noticeId={noticeId} /> : <NoticeForm />;
}

function EditNotice({ noticeId }: { noticeId: string }) {
  const { state, reload } = useApiData(() => noticesApi.get(noticeId), [noticeId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading notice" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Notice not found" />;
  }

  return <NoticeForm existing={state.data} />;
}

function NoticeForm({ existing }: { existing?: Notice }) {
  const navigate = useNavigate();
  const [values, setValues] = useState({ title: existing?.title ?? "", body: existing?.body ?? "" });
  const [previewing, setPreviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const cancelTo = existing ? `/notices/${existing.id}` : "/notices";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const notice = existing ? await noticesApi.edit(existing.id, values) : await noticesApi.publish(values);
      navigate(`/notices/${notice.id}`, { state: { saved: existing ? "Notice saved." : "Notice published." } });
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
        {existing ? existing.title : "Notices"}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{existing ? "Edit notice" : "New notice"}</h1>
      <p className="mt-1 text-sm text-muted">
        {existing ? "Changes appear immediately and the notice is marked as edited." : "Notices are public as soon as they're published."}
      </p>
      {error && (
        <div className="mt-6">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-5 border-t border-rule pt-6">
        <div className="max-w-3xl space-y-5">
          <TextField
            label="Title"
            required
            maxLength={fieldLimits.noticeTitle}
            value={values.title}
            onChange={(event) => setValues((current) => ({ ...current, title: event.target.value }))}
            errors={fieldErrors.title}
          />
          <div>
            <TextArea
              label="Notice"
              hint="Markdown: ## headings, **bold**, lists, links and tables. Line breaks are kept. Up to 20,000 characters."
              required
              rows={12}
              maxLength={fieldLimits.noticeBody}
              value={values.body}
              onChange={(event) => setValues((current) => ({ ...current, body: event.target.value }))}
              errors={fieldErrors.body}
            />
            <Button variant="secondary" className="mt-3" aria-expanded={previewing} aria-controls="notice-preview" onClick={() => setPreviewing(!previewing)}>
              {previewing ? "Hide preview" : "Show preview"}
            </Button>
            {previewing && (
              <div id="notice-preview" aria-label="Notice preview" role="region">
                {values.body.trim() ? <Statement text={values.body} /> : <p className="mt-3 text-muted">Write the notice to see the preview.</p>}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-6">
          <Button type="submit" busy={submitting}>
            {submitting ? "Saving…" : existing ? "Save changes" : "Publish notice"}
          </Button>
          <ButtonLink to={cancelTo} variant="secondary">
            Cancel
          </ButtonLink>
        </div>
      </form>
    </section>
  );
}
