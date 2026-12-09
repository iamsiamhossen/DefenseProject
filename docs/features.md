# Features

KYAU CP Chapter is the programming contest platform of the KYAU Programming Club (Department of CSE, Khwaja Yunus Ali University). It runs ICPC-style contests for students, individually or in teams of up to three, with automatic judging, live standings and a practice library.

This document lists what the platform does today, by role, as implemented in the code.

## Who uses it

| Role | Who | What they do |
|---|---|---|
| **Visitor** | Anyone, not signed in | Browse contests, standings, practice problems, notices, the blog and the leaderboard |
| **Student** | KYAU students with an approved account | Register for contests, solve problems, submit code, ask questions, practise |
| **Organizer** | Club organizers | Create and run contests, manage problems and students, judge, publish results and content |

## Contest life cycle

```mermaid
flowchart LR
    D[Draft] -->|publish| P[Published]
    P -->|unpublish, before registration opens| D
    P -->|start time| R[Running]
    R -->|end time| E[Ended]
    E -->|finalize| F[Finalized]
```

| Phase | What happens |
|---|---|
| **Draft** | Only organizers see it. Problems and test cases are prepared. A draft can be deleted. |
| **Published** | Everyone sees it. Registration opens and closes on schedule. |
| **Running** | Registered participants open the problems and submit. The scoreboard is live and freezes at the freeze time, if one is set. |
| **Ended** | No more submissions. Organizers review judging, then publish the final standings. |
| **Finalized** | Final standings are fixed, results count toward the club leaderboard, and the problems open for practice. |

## Visitors

| Feature | Page | Details |
|---|---|---|
| Homepage | `/` | The next or running contest with a live countdown, club standings (top 5), other upcoming contests, the latest notices (pinned first) and blog posts, and a worked example of how standings work |
| Contest list | `/contests` | Running, Upcoming and Past tabs with search; shows each contest's phase, start time, length, problems and registrations |
| Contest overview | `/contests/:id` | Description, schedule, the standard rules plus the contest's own rules, and registration status |
| Scoreboard | `/contests/:id/scoreboard` | Live ICPC scoreboard with problem balloons, first-solve stars, solved and tried counts, and freeze and final-standings notices |
| Big screen | `/contests/:id/scoreboard/screen` | A projector view of the public scoreboard, opened from the organizer live page: dark, large type, no menus, the contest name and time left (or Frozen, Contest over, Final standings) at the top. Respects the freeze, refreshes every 30 seconds while visible, and when the rows don't fit scrolls slowly down, pauses 5 seconds at the bottom and starts again from the top; with reduced motion it turns a page every 15 seconds. A Full screen button shows while the mouse moves. No row is highlighted as "You" |
| Club leaderboard | `/leaderboard` | Students ranked by problems solved across every finalized contest, then by total penalty; a team result counts for each member |
| Practice list | `/practice` | Practice problems with source, difficulty, tags and acceptance rate, with filters |
| Notices | `/notices`, `/notices/:id` | Club announcements; pinned notices first |
| Blog | `/blog`, `/blog/:id` | Articles, tutorials and contest experiences, read in a reading view (see below) |
| Accounts | `/register`, `/sign-in` | Student self-registration with student ID, batch and department; sign in with student ID or organizer email |
| Privacy | `/privacy` | What data is stored and why |

### Standard contest rules

Every contest overview lists these rules (updated 2026-12-06), followed by the contest's own rules under "For this contest":

1. Individual: you compete alone. Team: teams have up to 3 members and work only with their own team.
2. Problems open when the contest starts; submissions are accepted only while it runs.
3. Ranking is by problems solved, then penalty time (see [Scoring](#scoring)).
4. If the contest has a freeze: the scoreboard freezes before the end, and later results stay hidden until the final standings.
5. Write your own code; don't share code or solutions or get outside help.
6. Write your code in the platform editor; code pasted from outside the site is recorded.
7. The problem page runs in full screen; leaving full screen and switching to another window or app are logged for the organizers.
8. Ask about problems through Clarifications; answers to everyone apply to all participants.
9. Organizers can disqualify a participant who breaks these rules.

## Students

### Account

- **Registration and approval.** A new account waits until an organizer checks the student ID and approves it. Until then the student can sign in and browse, but can't take part. Rejected accounts see the organizer's reason.
- **Account page** (`/account`): profile, contest statistics and Change password.
- **Forgotten password:** an organizer sets a temporary password; the student must choose their own password at the next sign-in before using anything else.
- **Contest history** (`/my-contests`): every contest taken part in, with rank, problems solved and penalty.

### Registering

- **Individual contests:** one click to register, and withdraw while registration is open.
- **Team contests:**
  - One student creates a team and shares its invite code; teammates join with the code.
  - Teams have 1–3 members, and a student can be in one team per contest.
  - The leader can remove members, hand over leadership or disband the team while registration is open.

### During a contest

| Feature | Details |
|---|---|
| Contest pages | Once a contest starts, its pages become **Problems**, **Standings** and **Overview** tabs with a live clock |
| Problems list | `/contests/:id/problems`: each problem's limits, how many solved it, and your status (solved or number of tries) |
| Problem page | `/contests/:id/problems/:pid`: statement with math, limits, copyable samples, and the code editor |
| Code editor | Monaco editor (the editor used by VS Code) with C, C++17, Java and Python 3, adjustable font size, light and dark themes. Contest code is written here; code pasted from outside the site is recorded |
| Drafts and templates | Your code is saved automatically in the browser for each contest, problem and language, and comes back after a reload or when you return; the editor opens on the language you used last. Drafts never leave your device. Without a draft the editor starts with a template for the language (Java uses `public class Main`); an unchanged template is not run or submitted, and Reset puts it back after a confirmation |
| Run | Runs your code on the samples and shows each result, without counting as a submission |
| Custom input | Runs your code once on input you type (up to 64 KB) with the problem's limits and shows the output, error output, time and memory, or the compiler messages. Works even when a problem has no samples. Nothing is saved or judged. Runs of both kinds share one limit: once every 5 seconds |
| Submit | Sends a solution for judging (once every 10 seconds); the verdict appears automatically |
| Submissions | `/contests/:id/submissions` and `/contests/:id/submissions/:sid`: your team's submissions with verdict, time and memory |
| Clarifications | `/contests/:id/clarifications`: ask about a problem or "General" (once every 30 seconds); see answers and announcements |
| Full screen | The problem page asks to run in full screen during the contest |
| Print | Printing the problem page (or "Save as PDF") gives just the statement: contest, label, title, limits, every statement part with math, and the samples, in black on white. Menus, tabs, the editor, buttons and submissions are left out |

Verdicts: Accepted, Wrong answer, Time limit exceeded, Memory limit exceeded, Runtime error, Compilation error.

Answers are checked token by token with the ICPC/Kattis default rules: by default letter case and the amount of whitespace are ignored. Organizers can make a problem case-sensitive or whitespace-sensitive and set an absolute or relative tolerance for decimal numbers; with a tolerance, any number format is accepted (0.0314 matches 3.14e-2). The problem page shows the settings to organizers.

### Practice

- Problems from finalized contests and problems organizers add to the practice library.
- Practice submissions are judged like contest submissions but never change any standings.
- The practice list shows which problems you have solved.

## Organizers

### Dashboard (`/`)

- **Quick actions:** New contest, Practice problem, Publish notice, Write blog post.
- **Needs your attention:** students waiting for approval, unanswered questions, and judge warnings, each linking to the page that resolves it.
- **Live now:** for each running contest, the time left, how many are competing, who is away from the contest window right now, how many have activity signals, and totals of window leaves, full screen exits and external pastes (refreshed every 15 seconds).
- **Contests:** unfinished contests grouped by next step: waiting for final standings, upcoming, and drafts.

### Contests (`/organizer/contests`)

| Feature | Details |
|---|---|
| Create and edit | Title, description, additional rules, mode, and a schedule in Bangladesh time with a calendar, shortcuts and a visual timeline. A contest can be edited until it starts; times that have passed are locked. |
| Problems | Internal problems with a structured statement editor (statement, input, output, constraints, notes), time and memory limits, output checking settings, sample and hidden test cases (typed or uploaded as files or ZIP), difficulty and tags. Toph problem references (ID and URL) can also be added. |
| Statement check | When an internal problem is saved with no sample test, no hidden test, empty constraints or a missing time or memory limit, the form lists what is missing and asks to "Save anyway" or "Keep editing". It only warns; the server still rejects an empty limit |
| Solution test | Run a reference solution on every test case before publishing; nothing is stored |
| Publish | Needs at least one problem, a hidden test for every internal problem, and a future schedule |
| Unpublish | Back to draft, only before registration opens |
| Delete | Drafts only, when there are no registrations or submissions |
| Participants | Search registrations, see members, submission and solve counts and activity signals, export CSV, and withdraw, disqualify or reinstate with a reason |
| Live operations | `/organizer/contests/:id/live`: judging queue, submission pace chart and recent activity; once the contest starts, a **Not arrived** list of active participants or teams who haven't opened a problem yet (a team arrives when any member does) |
| Clarifications | `/organizer/contests/:id/clarifications`: answer privately or to everyone, dismiss, and send announcements |
| Submissions | `/organizer/contests/:id/submissions`: filter by status; **View code** under any submission, even while the contest is running; retry failed judging, cancel with a reason, rejudge one submission or every submission for the contest or one problem |
| Failed test | When an internal submission stops at its first failing test, organizers see "Wrong answer on test N" (also for time limit, memory limit and runtime error) in the submissions list and the judging monitor; participants and the scoreboard see only the verdict. N counts every test in judging order, samples first as listed, and the problem's test list shows each test's number as "Test N". Toph submissions and submissions judged before this was added show no number; a rejudge replaces it |
| Scoreboard and finalize | `/organizer/contests/:id/scoreboard`: the full board even during a freeze; publish the final standings once every submission is judged or cancelled |

### Students (`/organizer/students`)

- Filter by approval status and batch, and search by name or student ID.
- Approve or reject (with a reason), correct a student ID, disable or re-enable an account, and set a temporary password.
- A student's page shows their profile and full contest record.
- Export the list as CSV.

### Judging monitor (`/organizer/judging`)

- Judge queue across all contests and practice: in queue, judging, waiting for a remote verdict, and failed.
- Shows the oldest waiting submission and the last verdict time, and whether Judge0 is configured.
- Lists the 50 most recent submissions with a status filter.
- Refreshes every 10 seconds.

### Content

- **Notices:** publish, edit, delete, and **pin to top**.
- **Blog:** publish, edit and delete posts in three categories, with a live Markdown preview.
- **Practice library:** add problems directly to practice, outside any contest.

### Organizer account (`/account`)

- Profile (name, club role, department, phone), platform figures, your recorded actions, Change password, and the organizer team.
- New organizer accounts are created only with a server command, never from the website. A forgotten organizer password is reset the same way. The `scripts/*.cmd` helpers below are kept only on the machine that runs the server and are not in the repository; the `dotnet` commands work anywhere the server is set up.
  - Add an organizer: double-click `scripts/add-organizer.cmd` (asks for name, email and password), or run `dotnet run --project src/backend/KYAUCPChapter.API --launch-profile https -- provision-organizer --email <email> --name "<full name>"`.
  - Reset an organizer's password: double-click `scripts/reset-organizer-password.cmd`, or run `... -- reset-organizer-password --email <email>`. Lockout is cleared and other devices are signed out within a minute.
  - Change an organizer's email (also their sign-in name): double-click `scripts/change-organizer-email.cmd`, or run `... -- change-organizer-email --email <current email> --new-email <new email>`. Other devices are signed out within a minute.
  - Remove an organizer: double-click `scripts/remove-organizer.cmd` (asks for the email twice), or run `... -- remove-organizer --email <email>`. The account is disabled, not deleted: sign-in is refused, other devices are signed out within a minute and the organizer disappears from the organizer team, while their notices, blog posts and answers keep their name. The last active organizer can't be removed. Undo with `scripts/restore-organizer.cmd` or `... -- restore-organizer --email <email>`; the old password works again.
  - On a server, run the published app instead: `dotnet KYAUCPChapter.API.dll provision-organizer ...`, `... reset-organizer-password ...`, `... change-organizer-email ...`, `... remove-organizer ...` or `... restore-organizer ...`.

## Fair play: activity signals

While a contest is running, the platform records three kinds of activity and shows them to organizers next to each participant. A signal is information for the organizers, not an automatic penalty.

| Signal | Recorded when |
|---|---|
| Left full screen | The participant leaves full screen on the problem page |
| Left the window | The contest window is hidden or loses focus for more than 3 seconds; the time away is recorded, and "Away now" shows live |
| External paste | Code copied from outside the site is pasted into the editor (copying from the site itself, such as samples, is fine) |

Opening a problem while the contest runs is also recorded, once per person, but only to fill the **Not arrived** list on the live page. It is not a fair-play signal: it never appears in the Signals column, the counts, the dashboard or the CSV export.

## Scoring

ICPC rules, the same on every scoreboard and in the final standings:

1. Most problems solved ranks first.
2. Ties are broken by lower total penalty. A solved problem adds the minutes from the contest start to its first Accepted submission.
3. Each rejected try before that adds 20 minutes. Compilation errors and unsolved problems add nothing.
4. Equal solved count and penalty share a rank, and the next rank is skipped (1, 1, 3).
5. With a freeze, the public board stops showing results after the freeze time until the final standings are published.

## Reading and site experience

- **Blog reading view:**
  - reading time and a progress bar;
  - an "On this page" contents list that follows your position;
  - three text sizes, remembered between visits;
  - a distraction-free **Reading mode** that hides the site header and footer;
  - code blocks with the language shown and a Copy button.
- **Role-based navigation:**
  - Visitors and students see *Compete* (Contests, My contests, Practice, Leaderboard) and *Club* (Notices, Blog).
  - Organizers see *Organize* (Dashboard, Contests, Students, Judging) and *Club site* (Practice, Notices, Blog, Leaderboard).
  - An account menu holds the user's name, Account settings and Sign out.
- **Light and dark themes**, following the system setting until the user picks one.
- **Responsive** from phones to wide screens, with keyboard navigation, visible focus and screen-reader labels.
- **Times** are entered and shown in Bangladesh time (12-hour clock), and stored in UTC.

## Not built yet

| Item | Status |
|---|---|
| Toph judging | Organizers can add Toph problem references, but there's no Toph adapter yet. Participants don't see Toph problems and can't submit to them. |
| Deployment | The hosting provider and production setup are still to be decided. |
