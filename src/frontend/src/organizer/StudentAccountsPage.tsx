import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Download, Lock, LockOpen, UserCheck } from "lucide-react";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { formatDateTime } from "../contests/contestFormat";
import { ApprovalPill, DisabledPill } from "../students/StudentProfileView";
import { studentsApi, type ApprovalStatus, type StudentList } from "../students/studentsApi";
import { downloadCsv } from "./participantsCsv";
import { studentsCsv } from "./studentsCsv";

const statuses: { id: ApprovalStatus | null; label: string }[] = [
  { id: null, label: "All" },
  { id: "Pending", label: "Pending" },
  { id: "Approved", label: "Approved" },
  { id: "Rejected", label: "Rejected" },
];

const searchDelayMs = 250;

export function StudentAccountsPage() {
  const [params, setParams] = useSearchParams();
  const deleted = (useLocation().state as { deleted?: string } | null)?.deleted;
  const status = statuses.find((option) => option.id === params.get("status"))?.id ?? null;
  const batch = params.get("batch") ?? "";
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [search, setSearch] = useState(query);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query), searchDelayMs);
    return () => window.clearTimeout(timer);
  }, [query]);

  const { state, reload } = useApiData(() => studentsApi.list({ search, batch, status: status ?? undefined }), [search, batch, status]);
  const [shown, setShown] = useState<StudentList | null>(null);

  useEffect(() => {
    if (state.status === "ready") {
      setShown(state.data);
    }
  }, [state]);

  const data = state.status === "ready" ? state.data : shown;

  function setParam(name: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value) {
      next.set(name, value);
    } else {
      next.delete(name);
    }

    setParams(next, { replace: true });
  }

  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">Students</h1>
      <p className="mt-1 max-w-prose text-sm text-muted">
        Approve new accounts after checking the student ID, and open a student to see their profile or create a password reset link.
      </p>
      {deleted && (
        <div className="mt-6">
          <Alert tone="success">{deleted}</Alert>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Filter by approval" className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-rule bg-surface p-1 shadow-sm">
          {statuses.map((option) => {
            const selected = option.id === status;
            const count = data ? countFor(data, option.id) : null;
            return (
              <button
                key={option.label}
                type="button"
                aria-pressed={selected}
                onClick={() => setParam("status", option.id)}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium ${selected ? "bg-action text-on-action shadow-sm" : "text-muted hover:bg-ground hover:text-ink"}`}
              >
                {option.label}
                {count !== null && " "}
                {count !== null && (
                  <span className={`rounded-full px-1.5 text-xs tabular-nums ${selected ? "bg-action-strong" : "bg-ground"}`}>
                    <span className="sr-only">(</span>
                    {count}
                    <span className="sr-only">)</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex w-full flex-wrap gap-3 sm:w-auto">
          <label className="flex-1 sm:flex-none">
            <span className="sr-only">Batch</span>
            <select
              value={batch}
              onChange={(event) => setParam("batch", event.target.value || null)}
              className="block h-10 w-full control py-1.75 pr-8 pl-3 text-sm sm:w-40"
            >
              <option value="">All batches</option>
              {(data?.batches ?? (batch ? [batch] : [])).map((option) => (
                <option key={option} value={option}>
                  Batch {option}
                </option>
              ))}
            </select>
          </label>
          <div className="relative w-full sm:w-64">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              aria-label="Search by student ID or name"
              placeholder="Student ID or name"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setParam("q", event.target.value || null);
              }}
              className="block w-full control py-1.75 pr-3 pl-9 text-sm placeholder:text-muted"
            />
          </div>
          <Button
            variant="secondary"
            disabled={!data || data.students.length === 0}
            onClick={() => data && downloadCsv(`students${status ? `-${status.toLowerCase()}` : ""}${batch ? `-batch-${batch}` : ""}.csv`, studentsCsv(data.students))}
          >
            <Download aria-hidden="true" />
            Download CSV
          </Button>
        </div>
      </div>
      <div className="mt-4" aria-busy={state.status === "loading"}>
        {state.status === "error" ? (
          <LoadFailure error={state.error} onRetry={reload} />
        ) : data ? (
          <StudentTable list={data} filtered={Boolean(search.trim() || batch || status)} onChanged={reload} />
        ) : (
          <LoadingState label="Loading students" />
        )}
      </div>
    </section>
  );
}

function countFor(list: StudentList, status: ApprovalStatus | null): number {
  if (status === "Pending") {
    return list.pending;
  }

  if (status === "Approved") {
    return list.approved;
  }

  if (status === "Rejected") {
    return list.rejected;
  }

  return list.pending + list.approved + list.rejected;
}

const headCell = "px-4 py-2.5 font-medium";

function LockStatus({ id, name, lockedUntil, onChanged }: { id: string; name: string; lockedUntil: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function unlock() {
    setBusy(true);
    setError(null);
    try {
      await studentsApi.unlock(id);
      onChanged();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The account couldn't be unlocked.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-2">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-danger">
        <span className="inline-flex items-center gap-1">
          <Lock aria-hidden="true" className="size-3.5" />
          Locked until {formatDateTime(lockedUntil)}
        </span>
        <Button variant="secondary" busy={busy} onClick={unlock} aria-label={`Unlock ${name}`} className="min-h-8 px-2.5 py-1 text-xs">
          <LockOpen aria-hidden="true" />
          Unlock
        </Button>
      </p>
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function StudentTable({ list, filtered, onChanged }: { list: StudentList; filtered: boolean; onChanged: () => void }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<string[]>([]);

  const selectable = list.students.filter((student) => student.approvalStatus !== "Approved");
  const visibleSelected = selectable.filter((student) => selected.has(student.id));
  const allSelected = selectable.length > 0 && visibleSelected.length === selectable.length;

  if (list.students.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-rule-strong px-4 py-8 text-center text-sm text-muted">
        {filtered ? "No students match these filters." : "No student accounts yet. Students appear here when they register."}
      </p>
    );
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function approveSelected() {
    const targets = visibleSelected;
    const failed: string[] = [];
    setFailures([]);
    setProgress({ done: 0, total: targets.length });
    for (const [index, student] of targets.entries()) {
      try {
        await studentsApi.approve(student.id);
      } catch (caught) {
        failed.push(`${student.fullName}: ${caught instanceof ApiError ? caught.message : "approval failed."}`);
      }
      setProgress({ done: index + 1, total: targets.length });
    }

    setProgress(null);
    setFailures(failed);
    setSelected(new Set());
    onChanged();
  }

  return (
    <>
      {(visibleSelected.length > 0 || progress) && (
        <div role="region" aria-label="Bulk actions" className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-action/30 bg-action-soft px-4 py-2.5 text-sm">
          <p className="font-medium tabular-nums">
            {progress
              ? `Approving ${progress.done} of ${progress.total}…`
              : visibleSelected.length === 1
                ? "1 student selected"
                : `${visibleSelected.length} students selected`}
          </p>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button busy={progress !== null} onClick={approveSelected}>
              <UserCheck aria-hidden="true" />
              {progress ? "Approving…" : "Approve selected"}
            </Button>
            <Button variant="secondary" disabled={progress !== null} onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
          </div>
        </div>
      )}
      {failures.length > 0 && (
        <div className="mb-3">
          <Alert tone="error">
            {failures.length === 1 ? "1 student was not approved:" : `${failures.length} students were not approved:`}
            <ul className="mt-1 list-disc pl-5">
              {failures.map((failure) => (
                <li key={failure}>{failure}</li>
              ))}
            </ul>
          </Alert>
        </div>
      )}
      <div className="relative overflow-x-auto card">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <caption className="sr-only">Student accounts, pending approval first</caption>
          <thead>
            <tr className="table-head border-b border-rule">
              <th scope="col" className="w-10 px-4 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Select all students waiting for approval"
                  checked={allSelected}
                  disabled={selectable.length === 0 || progress !== null}
                  ref={(box) => {
                    if (box) {
                      box.indeterminate = visibleSelected.length > 0 && !allSelected;
                    }
                  }}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((student) => student.id)))}
                  className="size-4 accent-action"
                />
              </th>
              <th scope="col" className={headCell}>Name</th>
              <th scope="col" className={headCell}>Student ID</th>
              <th scope="col" className={headCell}>Batch</th>
              <th scope="col" className={headCell}>Department</th>
              <th scope="col" className={headCell}>Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {list.students.map((student) => {
              const canSelect = student.approvalStatus !== "Approved";
              const isSelected = selected.has(student.id);
              return (
                <tr key={student.id} className={isSelected ? "bg-action-soft" : "hover:bg-ground/50"}>
                  <td className="px-4 py-3">
                    {canSelect && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${student.fullName}`}
                        checked={isSelected}
                        disabled={progress !== null}
                        onChange={() => toggle(student.id)}
                        className="size-4 accent-action"
                      />
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Link to={`/organizer/students/${student.id}`} className="font-semibold text-ink hover:text-action">
                      {student.fullName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono">{student.studentId}</td>
                  <td className={`px-4 py-3 ${student.batch ? "" : "text-muted"}`}>{student.batch || "Not set"}</td>
                  <td className={`px-4 py-3 ${student.department ? "" : "text-muted"}`}>{student.department || "Not set"}</td>
                  <td className="px-4 py-3">
                    <span className="flex flex-wrap gap-1.5">
                      <ApprovalPill status={student.approvalStatus} />
                      {student.isDisabled && <DisabledPill />}
                    </span>
                    {student.lockedUntil && <LockStatus id={student.id} name={student.fullName} lockedUntil={student.lockedUntil} onChanged={onChanged} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
