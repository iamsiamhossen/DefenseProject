# Architecture

KYAU CP Chapter is a **modular monolith**: one React single-page app talking to one ASP.NET Core Web API, which owns one MySQL database and calls Judge0 to run code. There are no microservices, message queues or caches. The goal is the simplest design that stays correct during a live contest.

## System overview

```mermaid
flowchart LR
    Browser["Browser<br/>React SPA"] -- "HTTPS, JSON<br/>cookie + XSRF header" --> API["ASP.NET Core Web API<br/>(.NET 10)"]
    API -- "EF Core 10" --> DB[("MySQL 8.0")]
    API -- "HTTP (REST)" --> Judge0["Judge0 CE<br/>code execution"]
    subgraph API process
        Worker["Judging worker<br/>(background service)"]
    end
    Worker -- "picks Pending submissions" --> DB
    Worker -- "runs each test" --> Judge0
```

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7, Monaco Editor, react-markdown with KaTeX |
| Backend | ASP.NET Core Web API on .NET 10 |
| Data | EF Core 10 with `MySql.EntityFrameworkCore`, MySQL 8.0 |
| Identity | ASP.NET Core Identity with cookie authentication |
| Judging | Judge0 CE over HTTP |
| Tests | xUnit (backend), Vitest with Testing Library and jsdom (frontend), Playwright CLI for browser checks |

## Backend projects

The solution (`KYAUCPChapter.slnx`) has three production projects and three test projects. Dependencies point inward only:

```mermaid
flowchart TB
    API["KYAUCPChapter.API<br/>HTTP, auth, contracts"] --> Core["KYAUCPChapter.Core<br/>domain model and rules"]
    API --> Infra["KYAUCPChapter.Infrastructure<br/>EF Core, Identity, Judge0"]
    Infra --> Core
```

| Project | Responsibility | Main contents |
|---|---|---|
| **Core** | Business rules, with no framework dependencies | Entities with behaviour: `Contest`, `ContestSchedule`, `Problem`, `TestCase`, `Team`, `ContestRegistration`, `Submission`, `Clarification`, `ParticipantSignal`, `Notice`, `BlogPost`; scoring (`ScoreboardCalculator`, `ContestFinalizer`); `DomainException`, `Guard`, `FieldLengths` |
| **Infrastructure** | Persistence and external systems | `AppDbContext` and entity configurations, migrations, query and service classes per feature (for example `ContestManagementService`, `SubmissionService`, `ScoreboardService`), Identity (`ApplicationUser`, `AccountService`, password policy), judging (`SubmissionJudgingWorker`, `SubmissionProcessor`, `Judge0Client`, `CodeRunService`) |
| **API** | HTTP boundary | Controllers grouped by feature, request and response contracts with validation, security setup, rate limits, error handling, the `provision-organizer` command |

Rules that hold across the backend:

- **The domain decides.** Entities protect their own rules (for example, `Contest.Publish` refuses a contest without problems; `Submission.Rejudge` refuses a submission after the final standings). A broken rule throws a `DomainException`, which the API turns into a `400 Problem Details` response.
- **Thin controllers.** Controllers check access, call one service and map the result.
- **No generic repository.** Services and query classes use `AppDbContext` directly with focused LINQ queries.
- **Concurrency.** Operations that depend on a contest's registrations or state (registering, joining a team, rejudging, finalizing, editing) run in a `READ COMMITTED` transaction that first locks the contest row with `SELECT … FOR UPDATE`. Unique indexes are the final guard.
- **Time.** Every timestamp is stored in UTC and comes from an injected `TimeProvider`, so tests can control time.

## Frontend structure

The SPA in `src/frontend/src` is organized by feature, not by technical type:

| Folder | Contents |
|---|---|
| `api/` | `apiRequest` client (cookies, antiforgery header, Problem Details errors), `useApiData` loading hook |
| `auth/` | Session provider, sign-in, registration, password reset, account page, route guards |
| `layout/` | App frame, role-based navbar (`SiteNav.tsx`), footer, theme toggle, back-to-top |
| `home/` | Public homepage (next contest countdown, club standings, notices, standings explainer), privacy page |
| `contests/` | Contest list, contest pages, phase pills, rules, clocks, arena header |
| `participation/` | Registration and team management |
| `problems/` | Contest problems list and problem page |
| `submissions/` | Code editor (Monaco), submit, run tests, submission history |
| `scoreboard/` | Live and final scoreboards |
| `clarifications/` | Asking and reading clarifications |
| `signals/` | Full screen gate and activity signal reporting |
| `practice/` | Practice problem library |
| `leaderboard/`, `history/`, `notices/`, `blog/`, `students/` | The matching pages |
| `organizer/` | Dashboard, contest and problem management, participants, submissions review, live operations, judging monitor, organizer profile |
| `statements/` | Markdown and math renderer |
| `components/` | Shared UI: buttons, fields, alerts, pills, loading and error states |
| `test/` | Fake server and test setup |

In development, Vite serves the app on `http://localhost:5173` and proxies `/api` and `/health` to the API, so the browser sees a single origin.

## Request flow and security

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    B->>A: GET /api/auth/antiforgery
    A-->>B: token + antiforgery cookie
    B->>A: POST /api/auth/login (X-XSRF-TOKEN header)
    A-->>B: 200 + auth cookie (__Host-, HttpOnly, Secure)
    B->>A: POST /api/contests/{id}/problems/{pid}/submissions
    A->>A: auth policy, antiforgery, rate limit, domain rules
    A-->>B: 201 Created (submission Pending)
```

| Concern | How it's handled |
|---|---|
| Authentication | ASP.NET Core Identity with a `__Host-KYAUCPChapter.Auth` cookie (HttpOnly, Secure, SameSite=Lax). Security stamps are revalidated every minute, so disabling an account or changing a password signs the user out everywhere. |
| Authorization | Every endpoint requires a signed-in user unless marked anonymous. Two policies: **Student** and **Organizer** (one role each). |
| Approval gate | Students must be approved by an organizer before registering for contests or submitting. Disabled accounts can't sign in. |
| CSRF | Every state-changing request needs the `X-XSRF-TOKEN` header matching the antiforgery cookie. |
| Passwords | 8–15 characters with a digit, an uppercase and a lowercase letter. Accounts lock after repeated failed sign-ins. |
| Rate limits | Submissions: 1 per 10 s per user. Test runs: 1 per 5 s. Clarification questions: 1 per 30 s. Sign-in, registration and password reset: 300 per minute per network address. Rejected requests get `429` with `Retry-After`. |
| Response headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Referrer-Policy: no-referrer`. HSTS outside development. |
| CORS | Only the configured frontend origins, with credentials. |
| Errors | Problem Details (RFC 9457) everywhere; no stack traces or internal details leave the server. |
| Data hiding | Hidden test cases never reach participants. Other participants' source code is never returned, and your own source code is hidden while the contest is running. |
| Secrets | The connection string and Judge0 token live in .NET user secrets or environment configuration, never in tracked files. |

## Judging pipeline

Judging runs inside the API process as a hosted background service, `SubmissionJudgingWorker`.

```mermaid
stateDiagram-v2
    [*] --> Pending: student submits
    Pending --> Processing: worker picks the oldest
    Processing --> Completed: verdict from Judge0
    Processing --> AwaitingRemoteVerdict: external judge accepted it
    AwaitingRemoteVerdict --> Completed: remote verdict
    Processing --> Failed: judge error
    AwaitingRemoteVerdict --> Failed: timeout (30 min)
    Failed --> Pending: organizer retries
    Completed --> Pending: organizer rejudges
    Pending --> Cancelled: organizer cancels
    Failed --> Cancelled: organizer cancels
```

1. A submission is saved as **Pending**; the API returns immediately.
2. The worker takes the oldest Pending submission, marks it **Processing** and sends it to the judge for its problem type.
3. For internal problems, `Judge0JudgeProvider` runs the code on every test case in order with the problem's time and memory limits and stops at the first failing test. The verdict, highest time and highest memory are saved as **Completed**.
4. On a judge error the submission becomes **Failed** with a reason; organizers can retry or cancel it.
5. When idle, the worker waits 2 seconds before checking again. At start-up it marks submissions left in Processing by a crash as Failed, so nothing is stuck.
6. The design supports remote judges (`IRemoteJudgeProvider`, the `AwaitingRemoteVerdict` state, polling every 15 seconds with a 30-minute timeout). **Toph is the planned remote judge, but no Toph adapter exists yet.** Organizers can add Toph problem references, but participants don't see Toph problems and can't submit to them.

**Test runs** ("Run" in the editor) use `CodeRunService`. They run the code on the sample tests through Judge0 synchronously and store nothing.

**Languages:** C (GCC), C++17 (GCC), Java and Python 3. They're mapped to Judge0 language IDs in `appsettings.json`.

## Scoring

`ScoreboardCalculator` (in Core) computes ICPC-style standings from the submissions on every request:

- Rank by problems solved, then by lower total penalty.
- A solved problem adds the minutes from the contest start to its first Accepted submission, plus 20 minutes for every earlier rejected try. Compilation errors and unsolved problems add nothing.
- Equal solved count and penalty share a rank (1, 1, 3).
- With a freeze time, the public board only counts submissions made before the freeze. Organizers always see the full board.
- Disqualified participants are listed without a rank.

When an organizer finalizes an ended contest, `ContestFinalizer` checks that every submission is judged or cancelled, then writes `FinalStandings` and sets the contest to Finalized. Final standings never change after that, and the contest's problems open for practice.

## Live updates

There are no WebSockets. Pages that change during a contest poll the API: the public scoreboard every 30 seconds, submission results while a verdict is pending, the judging monitor every 10 seconds (paused while the tab is hidden), and the organizer dashboard's "Live now" panel every 15 seconds. Activity signals are sent by the browser as they happen.

## Configuration

| Setting | Where | Purpose |
|---|---|---|
| `ConnectionStrings:Default` | User secrets | MySQL connection |
| `Judge0:BaseUrl`, `Judge0:AuthToken`, `Judge0:AuthHeader` | User secrets or environment | Judge0 server. Without `BaseUrl`, no internal judge is registered: submissions wait as Pending and test runs report that the judge is unavailable |
| `Judge0:Languages` | `appsettings.json` | Language ID and compiler options per language |
| `Judging:IdleDelay`, `RemotePollInterval`, `RemoteVerdictTimeout` | `appsettings.json` | Worker timing (2 s, 15 s, 30 min) |
| `Cors:AllowedOrigins` | `appsettings.Development.json` | Allowed frontend origins |
| `RateLimits:AccountRequestsPerMinute` | Optional | Sign-in, registration and reset limit (default 60) |

Health check: `GET /health` (anonymous) reports `Healthy` when the database answers.

## Running locally

```bash
# Backend: https://localhost:7242 and http://localhost:5003
cd src/backend/KYAUCPChapter.API
dotnet run --launch-profile https

# Frontend: http://localhost:5173
cd src/frontend
npm install
npm run dev
```

Create the first organizer account (the password is typed in twice at a hidden prompt, never passed on the command line):

```bash
cd src/backend/KYAUCPChapter.API
dotnet run -- provision-organizer --email organizer@example.com --name "Full Name"
```

## Tests

| Suite | Command | Scope |
|---|---|---|
| `KYAUCPChapter.Core.Tests` | `dotnet test tests/KYAUCPChapter.Core.Tests` | Domain rules, scoring, freeze, penalties |
| `KYAUCPChapter.Infrastructure.Tests` | `dotnet test tests/KYAUCPChapter.Infrastructure.Tests` | EF Core mappings and constraints against a real MySQL test database |
| `KYAUCPChapter.API.Tests` | `dotnet test tests/KYAUCPChapter.API.Tests` | Full HTTP workflows with `WebApplicationFactory` and a real database; Judge0 is faked |
| Frontend | `npm test` in `src/frontend` (use `--maxWorkers=2` on low-memory machines) | Pages and components with a fake API server |
| Type check | `npm run typecheck` | TypeScript |

## Deployment

Production runs on one Azure VM: Ubuntu 22.04, 4 GB RAM with 4 GB swap, time zone Asia/Dhaka, at `https://kyaucp.eastasia.cloudapp.azure.com`. Everything runs on that VM.

```
Browser ──HTTPS──> nginx :443 ──┬── static SPA from /var/www/kyaucp
                                └── /api/, /health ──> API on 127.0.0.1:5000 (systemd)
                                                         ├── MySQL 8.0 on 127.0.0.1:3306
                                                         └── Judge0 CE on 127.0.0.1:2358 (Docker)
```

| Part | Where | Notes |
|---|---|---|
| Firewall | `ufw` | Allows only 22, 80 and 443. MySQL, the API and Judge0 listen on 127.0.0.1 only |
| nginx | `/etc/nginx/sites-available/kyaucp` | Serves the built frontend and proxies `/api/` and `/health` to the API. HTTP redirects to HTTPS. Sends HSTS (`max-age=31536000`) and hides the API's own copy so there is one header. `/assets/` is cached for a year, `index.html` is `no-cache`, and other paths fall back to `index.html` |
| TLS | Let's Encrypt via certbot | Renews automatically |
| API | systemd unit `kyaucp-api` | Runs `/opt/kyaucp-api/KYAUCPChapter.API.dll` as the `kyaucp-api` user, restarts on failure, starts after MySQL and Docker. Settings come from `/etc/kyaucp/api.env` (root only, mode 600), which holds the connection string and the Judge0 URL and token |
| MySQL | MySQL Community Server 8.0 | Database `kyau_cp_chapter`, with its own app user |
| Judge0 | Docker Compose in `/opt/judge0-v1.13.1` | Judge0 CE 1.13.1 with its own PostgreSQL and Redis, all `restart: always`. Needs cgroup v1, set on the kernel command line. Requests need the auth token |
| Source | `/opt/kyaucp` | A clone of `main`, used only to build releases |

Recovery after a reboot needs no manual step: nginx, MySQL, Docker with the Judge0 containers, the API and the timers all start on their own.

### Deploying a release

```bash
sudo /opt/kyaucp/deploy.sh
```

The script takes a lock so only one deploy runs at a time. It stops at the first error and runs these steps:

1. Back up the database.
2. Fast-forward `/opt/kyaucp` to `origin/main`. It refuses if the working tree has local changes.
3. Publish the API in Release mode and build an EF Core migration bundle.
4. Run `npm ci` and `npm run build` for the frontend.
5. Copy the API to `/opt/kyaucp-api`.
6. Apply migrations with the settings from `api.env`.
7. Copy the frontend to `/var/www/kyaucp`.
8. Restart `kyaucp-api`.
9. Wait until `/health` reports `Healthy`, both directly and through nginx over HTTPS.

If the health check fails, the script prints the service status and exits with an error.

### Organizer accounts

`sudo kyaucp-organizer <command>` runs the API's account commands as the service user, with `api.env` loaded. The commands are `provision-organizer`, `change-organizer-email`, `remove-organizer`, `restore-organizer` and `reset-organizer-password`. It needs an interactive terminal (`ssh -t`), because passwords are typed at a hidden prompt.

### Backups and monitoring

| Job | Schedule | What it does |
|---|---|---|
| `kyaucp-db-backup.timer` | Daily at 03:00, and before every deploy | `mysqldump --single-transaction` into a gzip file in `/var/backups/kyaucp`. Each file is checked with `gzip -t`. The newest 7 are kept |
| `kyaucp-disk-check.timer` | Daily at 08:00 | Logs each disk's use to syslog under tag `kyaucp-disk`, with a warning above 80% |

To copy the newest backup off the server:

```bash
ssh <vm> sudo kyaucp-latest-backup > kyau_cp_chapter.sql.gz
```

Restore with `gunzip -c <file> | mysql <database>`. A restore into a scratch database has been tested against the live data.
