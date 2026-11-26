import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { formatDateTime } from "../contests/contestFormat";
import type { ContestDetails } from "../contests/contestsApi";
import { participationApi, type ContestRegistrations } from "../participation/participationApi";

export function RegistrationsSection({ contest }: { contest: ContestDetails }) {
  const { state, reload } = useApiData(() => participationApi.registrations(contest.id), [contest.id]);

  return (
    <section aria-labelledby="registrations-heading" className="mt-10 max-w-3xl">
      <h2 id="registrations-heading" className="text-xl font-bold">
        Registrations
      </h2>
      <div className="mt-4">
        {state.status === "loading" && <LoadingState label="Loading registrations" />}
        {state.status === "error" && <LoadFailure error={state.error} onRetry={reload} />}
        {state.status === "ready" && <RegistrationsTable mode={contest.mode} registrations={state.data} />}
      </div>
    </section>
  );
}

function RegistrationsTable({ mode, registrations }: { mode: ContestDetails["mode"]; registrations: ContestRegistrations }) {
  const count = mode === "Individual" ? registrations.individuals.length : registrations.teams.length;
  if (count === 0) {
    return <p className="text-muted">{mode === "Individual" ? "No students have registered yet." : "No teams have registered yet."}</p>;
  }

  return (
    <>
      <p className="mb-3 text-muted tabular-nums">
        {mode === "Individual" ? `${count} ${count === 1 ? "student" : "students"}` : `${count} ${count === 1 ? "team" : "teams"}`}
      </p>
      <div className="overflow-x-auto rounded-md border border-rule bg-surface">
        <table className="w-full min-w-[34rem] text-left tabular-nums">
          <caption className="sr-only">{mode === "Individual" ? "Registered students" : "Registered teams"}</caption>
          <thead>
            <tr className="border-b border-rule text-sm text-muted">
              <th scope="col" className="px-4 py-2 font-semibold">{mode === "Individual" ? "Student" : "Team"}</th>
              <th scope="col" className="px-4 py-2 font-semibold">{mode === "Individual" ? "Student ID" : "Members"}</th>
              <th scope="col" className="px-4 py-2 font-semibold">Registered</th>
            </tr>
          </thead>
          <tbody>
            {mode === "Individual"
              ? registrations.individuals.map((individual) => (
                  <tr key={individual.registrationId} className="border-b border-rule last:border-b-0">
                    <td className="px-4 py-3 font-semibold">{individual.fullName}</td>
                    <td className="px-4 py-3">{individual.studentId}</td>
                    <td className="px-4 py-3">{formatDateTime(individual.registeredAt)}</td>
                  </tr>
                ))
              : registrations.teams.map((team) => (
                  <tr key={team.registrationId} className="border-b border-rule align-top last:border-b-0">
                    <td className="px-4 py-3 font-semibold">{team.name}</td>
                    <td className="px-4 py-3">
                      <ul className="space-y-1">
                        {team.members.map((member) => (
                          <li key={`${team.teamId}-${member.studentId}-${member.fullName}`}>
                            {member.fullName} <span className="text-muted">{member.studentId}</span>
                            {member.isLeader && <span className="ml-2 text-sm text-muted">Leader</span>}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-4 py-3">{formatDateTime(team.registeredAt)}</td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
