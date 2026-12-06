import type { ReactNode } from "react";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

export function PrivacyPage() {
  return (
    <article className="max-w-prose">
      <h1 className="text-2xl font-semibold tracking-tight">Privacy</h1>
      <p className="mt-2 text-muted">How CP CHAPTER, KYAU uses the information you give it.</p>

      <Part title="What we store">
        <ul className="list-disc space-y-1 pl-6">
          <li>Your account: full name, university student ID, batch and department, and whether an organizer approved it (with their reason if they didn't). Your password is stored only as a secure hash. Accounts created before student ID sign-in may still hold the email address used then; it is no longer shown or used.</li>
          <li>Your participation: the contests you register for, your team and its members, and when you registered.</li>
          <li>Your submissions: the source code, language, the time the server received it, the result, and the running time and memory.</li>
          <li>Final standings: your rank, solved count, penalty and the name shown on the scoreboard when the results are published.</li>
        </ul>
        <p>Code you only run on your own input is sent to the judge and not kept.</p>
      </Part>

      <Part title="Who can see it">
        <ul className="list-disc space-y-1 pl-6">
          <li>Everyone: published contests, scoreboards and final standings, including participant and team names and whether a participant was disqualified.</li>
          <li>Your teammates: your team's submissions and their source code.</li>
          <li>
            Club organizers: your profile (name, student ID, batch, department, approval status, contest counts, problems solved, submissions,
            acceptance rate and recent contests), registrations, every submission and its judging status, and your clarification questions.
          </li>
          <li>If organizers withdraw or disqualify a registration, they record a reason, which you and your teammates see.</li>
          <li>Your profile is visible only to you and the organizers. Students outside your team never see your student ID or your source code.</li>
        </ul>
      </Part>

      <Part title="Judging">
        <p>To judge your code, it is sent to the platform's judging service, which compiles and runs it in an isolated sandbox.</p>
      </Part>

      <Part title="Cookies and browser storage">
        <p>
          We use a sign-in cookie and a security cookie that protects your actions from forged requests. Your browser also remembers whether
          you chose the light or dark theme. There is no advertising or tracking.
        </p>
      </Part>

      <Part title="How long we keep it">
        <p>
          Contest results and submissions are kept as the club's contest record. There is no self-service account deletion yet; ask a club
          organizer if you want your account removed or your details corrected.
        </p>
      </Part>
    </article>
  );
}
