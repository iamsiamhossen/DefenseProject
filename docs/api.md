# API reference

The KYAU CP Chapter backend is a JSON REST API built with ASP.NET Core. This reference is generated from the controllers in `src/backend/KYAUCPChapter.API`: **96 endpoints in 25 controllers**, plus a health check.

## Conventions

| Topic | Rule |
|---|---|
| Base path | Every endpoint starts with `/api`, except the health check `/health` |
| Format | JSON in and out. Property names are camelCase; enums are strings (`"Running"`, `"WrongAnswer"`) |
| IDs | GUIDs, for example `0199d000-0000-7000-8000-00000000d001` |
| Times | ISO 8601 in UTC (`2026-12-29T09:00:00Z`). The frontend shows them in Bangladesh time (UTC+6) |
| Authentication | Cookie session from `POST /api/auth/login`. Send requests with credentials |
| CSRF | Every `POST`, `PUT` and `DELETE` needs the `X-XSRF-TOKEN` header. Get the token from `GET /api/auth/antiforgery` |
| Errors | [Problem Details](https://www.rfc-editor.org/rfc/rfc9457): `title`, `status`, `detail`, and `errors` per field for validation failures |

### Access levels

| Level | Meaning |
|---|---|
| **Public** | No sign-in needed |
| **Signed in** | Any signed-in user |
| **Student** | Signed-in student; actions that take part in contests also require an **approved** account |
| **Organizer** | Signed-in organizer |

### Status codes

| Code | When |
|---|---|
| `200 OK` / `201 Created` / `204 No Content` | Success |
| `400 Bad Request` | Validation error, a business rule was broken (for example "Only a draft contest can be deleted."), or a missing or invalid CSRF token |
| `401 Unauthorized` | Not signed in |
| `403 Forbidden` | Wrong role, account not approved or disabled, a temporary password not yet changed, or contest access not allowed yet |
| `404 Not Found` | Unknown item, or an item outside the given contest |
| `429 Too Many Requests` | Rate limit reached; the `Retry-After` header gives the wait in seconds |
| `503 Service Unavailable` | Running code when the judge is not configured, can't be reached or fails |

### Rate limits

| Policy | Limit | Applies to |
|---|---|---|
| Submissions | 1 per 10 seconds per user | Submitting a solution |
| Runs | 1 per 5 seconds per user | Running code on sample tests or custom input (participants) and testing a solution (organizers); one shared limit |
| Clarifications | 1 per 30 seconds per user | Asking a question |
| Accounts | 300 per minute per network address | Sign in, register, reset password |

---

## Authentication and account

| Method | Path | Access | Body | Description |
|---|---|---|---|---|
| GET | `/api/auth/antiforgery` | Public | | Returns `{ requestToken, headerName }` and sets the antiforgery cookie |
| POST | `/api/auth/register` | Public, rate-limited | `fullName`, `studentId`, `batch`, `department`, `password` | Creates a student account (waits for organizer approval). `201` with the current user |
| POST | `/api/auth/login` | Public, rate-limited | `identifier` (student ID or organizer email), `password` | Signs in and sets the auth cookie |
| POST | `/api/auth/change-password` | Signed in | `currentPassword`, `newPassword` | Changes your password |
| POST | `/api/auth/logout` | Signed in | | Signs out |
| GET | `/api/auth/me` | Signed in | | The current user |
| GET | `/api/me/profile` | Student | | Your student profile with contest statistics |
| GET | `/api/me/contest-history` | Student | | Contests you took part in, with your results |

Current user (`/api/auth/me`, login, register):

```json
{
  "id": "…",
  "email": null,
  "fullName": "Anika Rahman",
  "studentId": "221-15-001",
  "batch": "52",
  "department": "CSE",
  "approvalStatus": "Approved",
  "approvalReason": null,
  "roles": ["Student"],
  "mustChangePassword": false
}
```

While `mustChangePassword` is true (the user signed in with an organizer-issued temporary password), every signed-in request except `GET /api/auth/me`, `POST /api/auth/change-password` and `POST /api/auth/logout` returns `403` with the title "Set a new password before continuing.". Changing the password clears it.

Passwords: 8–15 characters with at least one digit, one uppercase and one lowercase letter.

---

## Contests (public)

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/contests` | Public | Published and finalized contests, newest first |
| GET | `/api/contests/{contestId}` | Public | Contest details, schedule, phase and rules |
| GET | `/api/contests/{contestId}/scoreboard` | Public | Live standings, frozen standings or final standings; 404 for the practice library |
| GET | `/api/leaderboard` | Public | Club leaderboard across all finalized contests |
| GET | `/api/practice/problems` | Public | Practice problems; includes your solved status when you're a student |
| GET | `/api/submission-languages` | Signed in | `[{ id, name }]`: `c`, `cpp17`, `java`, `python3` |

Contest summary (list item):

```json
{
  "id": "…",
  "title": "ICPC Collaborative Contest",
  "mode": "Team",
  "phase": "Published",
  "registrationOpensAt": "2026-12-20T18:00:00Z",
  "registrationClosesAt": "2026-12-28T17:59:00Z",
  "startsAt": "2026-12-29T09:00:00Z",
  "endsAt": "2026-12-29T14:00:00Z",
  "isRegistrationOpen": false,
  "problemCount": 2,
  "participantCount": 0
}
```

`phase` is one of `Draft`, `Published` (before the start), `Running`, `Ended` or `Finalized`. Details add `description`, `rules`, `durationMinutes`, `freezeAt` and `isPracticeLibrary`.

Scoreboard:

```json
{
  "phase": "Running",
  "startsAt": "…",
  "freezeAt": null,
  "isPublicBoardFrozen": false,
  "finalizedAt": null,
  "problems": [{ "id": "…", "label": "A", "title": "Rectangle Area" }],
  "rows": [{
    "rank": 1, "isDisqualified": false, "displayName": "Null Pointers",
    "solvedCount": 3, "totalPenalty": 194, "isMine": false,
    "problems": [{ "problemId": "…", "isSolved": true, "penalizedAttempts": 1, "solvedAtMinute": 12 }]
  }]
}
```

---

## Taking part in a contest (students)

All paths start with `/api/contests/{contestId}`.

### Registration and teams

| Method | Path | Body | Description |
|---|---|---|---|
| GET | `/participation` | | Your registration: `{ kind: None \| Individual \| Team, registeredAt, team, status, statusReason }` |
| POST | `/registration` | | Register for an individual contest |
| DELETE | `/registration` | | Withdraw your individual registration |
| POST | `/teams` | `name` | Create a team (you become the leader) |
| POST | `/teams/join` | `inviteCode` | Join a team with its invite code |
| POST | `/team/leave` | | Leave your team |
| DELETE | `/team/members/{memberUserId}` | | Leader removes a member |
| POST | `/team/leader` | `userId` | Leader hands over leadership |
| DELETE | `/team` | | Leader disbands the team |

Registration changes are only allowed while registration is open. A team has 1–3 members, and a student can be in one team per contest.

### Problems, code and submissions

| Method | Path | Body | Description |
|---|---|---|---|
| GET | `/problems` | | Contest problems: for participants from the start; for any student once the final standings are published (practice) |
| GET | `/problems/{problemId}` | | Statement, limits and sample tests |
| POST | `/problems/{problemId}/runs` | `language`, `sourceCode` | Runs your code on the sample tests. Rate-limited. Returns `{ compilationError, compilerOutput, tests: [...] }`; nothing is stored |
| POST | `/problems/{problemId}/custom-runs` | `language`, `sourceCode`, `input` (up to 64 KB) | Runs your code once on your own input with the problem's limits. Shares the run rate limit. Returns `{ compilationError, compilerOutput, outcome, output, errorOutput, timeMs, memoryKb, truncated }`; `outcome` is `Finished`, `TimeLimitExceeded`, `MemoryLimitExceeded` or `RuntimeError`. Nothing is stored or judged |
| POST | `/problems/{problemId}/submissions` | `language`, `sourceCode` | Submits a solution (max 64 KB). Rate-limited. `201` with the submission in `Pending` |
| GET | `/submissions?problemId=` | | Your submissions (yours or your team's) |
| GET | `/submissions/{submissionId}` | | One submission. Source code is hidden while the contest is running |

Both run endpoints (custom input added 2026-12-06) work for active registered participants while the contest is running, and for practice once the final standings are published, on internal problems only. A custom run works even when the problem has no samples. Input over 64 KB returns `400` with the error on `input`; output, error output and compiler messages are each cut to 64 KB. Code drafts and language templates live only in the browser; there is no endpoint for them.

### Clarifications and activity signals

| Method | Path | Body | Description |
|---|---|---|---|
| GET | `/clarifications` | | Announcements, answers to everyone, and your own questions |
| POST | `/clarifications` | `problemId` (empty for General), `question` | Ask a question while the contest is running. Rate-limited |
| POST | `/signals` | `kind`: `FullscreenExit`, `ExternalPaste`, `WindowLeave` or `ContestOpened` | Records fair-play activity. Returns `{ id }` for a window leave. `ContestOpened` marks arrival: it is stored once per person (a repeat returns the same `id`), doesn't count toward the signal limit and never appears in signal counts |
| POST | `/signals/{signalId}/end` | | Ends a window leave and records how long you were away |

---

## Organizer: contests

All paths start with `/api/organizer/contests`. Access: **Organizer**.

| Method | Path | Body | Description |
|---|---|---|---|
| GET | `/` | | All contests, including drafts |
| GET | `/{id}` | | `{ contest, problemCount }` |
| POST | `/` | Contest body below | Creates a draft. `201` |
| PUT | `/{id}` | Contest body below | Edits a contest before it starts; times already passed can't change |
| POST | `/{id}/publish` | | Publishes a draft (needs problems, hidden tests and a future schedule) |
| POST | `/{id}/unpublish` | | Back to draft, only before registration opens |
| DELETE | `/{id}` | | Deletes a draft without registrations or submissions |
| GET | `/{id}/scoreboard` | | Full scoreboard (ignores the freeze) and the number of unresolved submissions; 404 for the practice library |
| GET | `/{id}/live` | | Live operations: judging queue, recent activity and submission pace. `notArrived` lists active registrations (`registrationId`, `name`, team `members`) with no `ContestOpened` signal; empty before the start |
| POST | `/{id}/finalize` | | Publishes the final standings after the contest ends; every submission must be judged or cancelled |

Contest body:

```json
{
  "title": "KYAU Monthly Contest 12",
  "description": "",
  "rules": "Bring your student ID.",
  "mode": "Individual",
  "registrationOpensAt": "2030-01-01T03:00:00Z",
  "registrationClosesAt": "2030-01-05T03:00:00Z",
  "startsAt": "2030-01-06T03:00:00Z",
  "durationMinutes": 180,
  "freezeAt": null
}
```

### Problems and test cases

Paths start with `/api/organizer/contests/{contestId}/problems`.

| Method | Path | Body | Description |
|---|---|---|---|
| GET | `/` | | Problems with type, limits and test counts |
| GET | `/{problemId}` | | Full problem with all test cases |
| POST | `/internal` | `label`, `title`, `statement`, `timeLimitMs` (1,000–15,000), `memoryLimitKb` (16,384–524,288), `outputChecking`, `testCases[]` | Adds a Judge0 problem |
| PUT | `/{problemId}/internal` | Same without `testCases` | Edits it |
| POST | `/toph` | `label`, `title`, `externalProblemId`, `externalProblemUrl` | Adds a Toph problem reference |
| PUT | `/{problemId}/toph` | Same | Edits it |
| PUT | `/{problemId}/classification` | `difficulty`, `tags[]` | Sets difficulty and topic tags |
| DELETE | `/{problemId}` | | Deletes a problem |
| POST | `/{problemId}/runs` | `language`, `sourceCode` | Tests a solution on every test case; nothing is stored. Rate-limited |
| POST | `/{problemId}/test-cases` | `input`, `expectedOutput`, `isSample` | Adds a test (samples up to 10,000 characters, hidden up to 1 MB) |
| GET | `/{problemId}/test-cases/{position}` | | One full test case |
| PUT | `/{problemId}/test-cases/{position}` | `input`, `expectedOutput` | Edits a test case |
| DELETE | `/{problemId}/test-cases/{position}` | | Deletes a test case |

`outputChecking` is optional: `{ caseSensitive, spaceChangeSensitive, floatAbsoluteTolerance, floatRelativeTolerance }`. Both flags default to false and both tolerances to null (the CLICS defaults). A tolerance must be zero or positive; otherwise `400` with the error on `OutputChecking.FloatAbsoluteTolerance` or `OutputChecking.FloatRelativeTolerance`. Problem details return the same object for internal problems and `null` for Toph problems.

Problems in a contest can only change before it starts. Practice-library problems can change at any time.

### Participants, submissions and clarifications

| Method | Path | Body | Description |
|---|---|---|---|
| GET | `/{contestId}/participants?search=` | | Registrations with members, status, submission counts and activity signals |
| POST | `/{contestId}/participants/{registrationId}/withdraw` | `reason` | Withdraws a participant |
| POST | `/{contestId}/participants/{registrationId}/disqualify` | `reason` | Disqualifies a participant |
| POST | `/{contestId}/participants/{registrationId}/reinstate` | `reason` | Reinstates a participant |
| GET | `/{contestId}/submissions?status=` | | Every submission with participant, failure and cancellation reasons, and `failedTestNumber` (organizers only, also on the detail and `/api/organizer/judging`) |
| GET | `/{contestId}/submissions/{submissionId}` | | One submission with its `sourceCode`, in every contest phase (participants still can't see code while the contest runs) |
| POST | `/{contestId}/submissions/{submissionId}/retry` | | Queues a **Failed** submission again |
| POST | `/{contestId}/submissions/{submissionId}/rejudge` | | Rejudges one **Completed** internal submission |
| POST | `/{contestId}/submissions/rejudge?problemId=` | | Rejudges every judged submission in the contest or for one problem. Returns `{ rejudged }` |
| POST | `/{contestId}/submissions/{submissionId}/cancel` | `reason` | Cancels an unresolved submission |
| GET | `/{contestId}/clarifications` | | All questions and announcements |
| POST | `/{contestId}/clarifications/{clarificationId}/answer` | `answer`, `audience`: `Asker` or `AllParticipants` | Answers a question |
| POST | `/{contestId}/clarifications/{clarificationId}/dismiss` | | Dismisses a question without an answer |
| POST | `/{contestId}/announcements` | `problemId` (optional), `text` | Sends an announcement to all participants |

Rejudging is refused for contest submissions once the final standings are published, and for Toph problems.

---

## Organizer: people and platform

| Method | Path | Body | Description |
|---|---|---|---|
| GET | `/api/organizer/overview` | | Dashboard counts: students to approve, open questions, judge health |
| GET | `/api/organizer/judging?status=` | | Judge queue status and the 50 most recent submissions across all contests |
| GET | `/api/organizer/me` | | Your organizer profile, platform figures and recorded actions |
| PUT | `/api/organizer/me` | `fullName`, `designation`, `department`, `phone` | Edits your profile |
| GET | `/api/organizer/team` | | All organizers |
| GET | `/api/organizer/students?search=&batch=&status=` | | Student directory with filters |
| GET | `/api/organizer/students/{studentId}` | | Student profile and contest record |
| POST | `/api/organizer/students/{studentId}/approve` | | Approves an account |
| POST | `/api/organizer/students/{studentId}/reject` | `reason` | Rejects an account |
| POST | `/api/organizer/students/{id}/student-id` | `studentId` | Corrects a student ID |
| POST | `/api/organizer/students/{studentId}/disable` | | Disables an account (signs it out everywhere) |
| POST | `/api/organizer/students/{studentId}/enable` | | Re-enables an account |
| POST | `/api/organizer/students/{studentId}/unlock` | | Clears a sign-in lockout without changing the password; 400 if the account is not locked |
| POST | `/api/organizer/students/{studentId}/temporary-password` | | Sets a generated temporary password and returns it once (`password`), and clears any sign-in lockout; the student must change it at next sign-in |

Organizer accounts are created only with the server command `provision-organizer`, and removed or restored only with `remove-organizer` and `restore-organizer`; there are no endpoints for them. `GET /api/organizer/team` lists active organizers only.

---

## Notices and blog

| Method | Path | Access | Body | Description |
|---|---|---|---|---|
| GET | `/api/notices` | Public | | Notices: pinned first, then newest first. Each has `isPinned` |
| GET | `/api/notices/{id}` | Public | | One notice (Markdown body) |
| POST | `/api/organizer/notices` | Organizer | `title`, `body` | Publishes a notice. `201` |
| PUT | `/api/organizer/notices/{id}` | Organizer | `title`, `body` | Edits it |
| POST | `/api/organizer/notices/{id}/pin` | Organizer | | Pins it to the top |
| POST | `/api/organizer/notices/{id}/unpin` | Organizer | | Unpins it |
| DELETE | `/api/organizer/notices/{id}` | Organizer | | Deletes it |
| GET | `/api/blog?category=` | Public | | Posts, newest first; filter `Article`, `Tutorial` or `Experience` |
| GET | `/api/blog/{id}` | Public | | One post (Markdown body) |
| POST | `/api/organizer/blog` | Organizer | `title`, `summary`, `category`, `body` | Publishes a post. `201` |
| PUT | `/api/organizer/blog/{id}` | Organizer | Same | Edits it |
| DELETE | `/api/organizer/blog/{id}` | Organizer | | Deletes it |

---

## Health

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/health` | Public | `Healthy` when the API can reach the database |
