# Database

KYAU CP Chapter stores everything in one **MySQL 8.0** database, accessed through **Entity Framework Core 10** with the official `MySql.EntityFrameworkCore` provider. The schema is created and evolved only by EF Core migrations.

This document describes the schema as it exists in the code today (`AppDbContextModelSnapshot.cs`, 18 migrations, the latest being `AddNoticePinning`).

## At a glance

| | |
|---|---|
| Engine | MySQL Community Server 8.0 |
| Access | EF Core 10, `MySql.EntityFrameworkCore` 10.0.12 |
| Tables | 14 application tables + 7 ASP.NET Core Identity tables |
| Primary keys | GUIDs stored as `char(36)` (version 7 GUIDs, so new rows sort by creation time) |
| Times | Always UTC, `datetime(6)` (microsecond precision) |
| Enums | Stored as readable text (`varchar(32)`), for example `Status = 'Published'` |
| Rules in the database | Primary and foreign keys, unique indexes and check constraints. Business rules live in the domain model (`KYAUCPChapter.Core`). |
| Connection string | Kept in .NET user secrets (`ConnectionStrings:Default`), never in a tracked file |

## Entity relationship diagram

```mermaid
erDiagram
    AspNetUsers ||--o{ ContestRegistrations : "registers (individual)"
    AspNetUsers ||--o{ TeamMembers : "is member"
    AspNetUsers ||--o{ Submissions : submits
    AspNetUsers ||--o{ Notices : writes
    AspNetUsers ||--o{ BlogPosts : writes
    AspNetUsers ||--o{ AspNetUserRoles : has
    AspNetRoles ||--o{ AspNetUserRoles : grants

    Contests ||--o{ Problems : contains
    Problems ||--o{ TestCases : "is judged by"
    Contests ||--o{ Teams : has
    Teams ||--o{ TeamMembers : has
    Teams ||--o| ContestRegistrations : "registers (team)"
    Contests ||--o{ ContestRegistrations : has
    ContestRegistrations ||--o{ Submissions : makes
    Problems ||--o{ Submissions : receives
    ContestRegistrations ||--o| FinalStandings : "is ranked in"
    Contests ||--o{ Clarifications : has
    ContestRegistrations ||--o{ Clarifications : asks
    Contests ||--o{ ParticipantSignals : records
    ContestRegistrations ||--o{ ParticipantSignals : produces
```

## Tables

### Contests

One row per contest. The schedule is a value object in the domain (`ContestSchedule`) mapped onto columns of this table.

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `Title` | varchar(200) | Required |
| `Description` | text | Required, may be empty |
| `Rules` | varchar(4000) | Contest-specific extra rules; empty when none |
| `Mode` | varchar(32) | `Individual` or `Team` |
| `Status` | varchar(32) | `Draft`, `Published` or `Finalized` |
| `RegistrationOpensAt` | datetime(6) | |
| `RegistrationClosesAt` | datetime(6) | |
| `StartsAt` | datetime(6) | |
| `DurationMinutes` | int | |
| `FreezeAt` | datetime(6), nullable | Scoreboard freeze time, optional |
| `FinalizedAt` | datetime(6), nullable | Set when final standings are published |
| `IsPracticeLibrary` | tinyint(1) | Default `false`; true only for the built-in practice library |

Check constraints:

- `CK_Contests_Duration`: `DurationMinutes > 0`
- `CK_Contests_RegistrationWindow`: registration opens ≤ registration closes ≤ start
- `CK_Contests_FreezeAt`: the freeze is empty, or strictly between the start and the end
- `CK_Contests_FinalizedAt`: `FinalizedAt` is set exactly when `Status = 'Finalized'`

The **phase** shown in the app (`Draft`, `Published`, `Running`, `Ended`, `Finalized`) is not stored. It is derived from `Status` and the current time.

The migration `AddPracticeLibrary` seeds one special contest, `Practice library` (id `0199d000-0000-7000-8000-00000000d001`), which holds organizer-added practice problems.

### Problems

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `ContestId` | char(36) | FK → `Contests`, cascade delete |
| `Type` | varchar(32) | `Internal` (judged by Judge0) or `Toph` (external reference) |
| `Label` | varchar(10) | `A`, `B`, …; `P1`, `P2`, … in the practice library |
| `Title` | varchar(200) | |
| `Statement` | longtext, nullable | Markdown with math; internal problems only |
| `TimeLimitMs` | int, nullable | 1,000–15,000 ms, internal problems only |
| `MemoryLimitKb` | int, nullable | 16,384–524,288 KB, internal problems only |
| `ExternalProblemId` | varchar(100), nullable | Toph problems only |
| `ExternalProblemUrl` | varchar(500), nullable | Toph problems only |
| `Difficulty` | varchar(16), nullable | `Easy`, `Medium`, `Hard` |
| `Tags` | varchar(400) | Comma-separated topic tags (19 fixed tags, for example `Greedy`, `DynamicProgramming`) |

Unique index: (`ContestId`, `Label`): labels are unique within a contest.

### TestCases

| Column | Type | Notes |
|---|---|---|
| `ProblemId` | char(36) | Part of the primary key; FK → `Problems`, cascade delete |
| `Position` | int | Part of the primary key; order of the test |
| `IsSample` | tinyint(1) | Samples are shown to participants; hidden tests are not |
| `Input` | longtext | Up to 10,000 characters for samples, 1 MB for hidden tests |
| `ExpectedOutput` | longtext | Same limits |

### Teams and TeamMembers

`Teams`

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `ContestId` | char(36) | FK → `Contests`, restrict |
| `Name` | varchar(100) | |
| `NormalizedName` | varchar(100) | Unique per contest (case-insensitive name check) |
| `InviteCode` | char(10) | Unique; teammates join with it |
| `LeaderUserId` | char(36) | FK → `AspNetUsers` |

`TeamMembers`

| Column | Type | Notes |
|---|---|---|
| `TeamId`, `UserId` | char(36) | Composite primary key |
| `ContestId` | char(36) | Unique with `UserId`: one team per student per contest |
| `JoinedAt` | datetime(6) | |

A team has at most 3 members (enforced in the domain model).

### ContestRegistrations

A registration is either one student (individual contest) or one team (team contest).

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `ContestId` | char(36) | FK → `Contests`, restrict |
| `StudentUserId` | char(36), nullable | Individual registration |
| `TeamId` | char(36), nullable | Team registration; unique; cascade when the team is deleted |
| `RegisteredAt` | datetime(6) | |
| `Status` | varchar(32) | `Active`, `Withdrawn` or `Disqualified` |
| `StatusReason` | varchar(500), nullable | Required unless `Active` |
| `StatusChangedAt` | datetime(6), nullable | |
| `StatusChangedByUserId` | char(36), nullable | The organizer who changed it |

Constraints:

- Unique (`ContestId`, `StudentUserId`): a student registers once per contest.
- `CK_ContestRegistrations_SingleParticipant`: exactly one of `StudentUserId` and `TeamId` is set.
- `CK_ContestRegistrations_StatusReason`: a withdrawn or disqualified registration has a reason and a time.

### Submissions

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `RegistrationId` | char(36), nullable | FK → `ContestRegistrations`; empty for practice |
| `IsPractice` | tinyint(1) | |
| `ProblemId` | char(36) | FK → `Problems`, restrict |
| `SubmittedByUserId` | char(36) | The actual team member who submitted |
| `Language` | varchar(50) | `c`, `cpp17`, `java` or `python3` |
| `SourceCode` | mediumtext | Up to 64 KB of UTF-8 |
| `ReceivedAt` | datetime(6) | Server time; used for penalties |
| `Status` | varchar(32) | `Pending`, `Processing`, `AwaitingRemoteVerdict`, `Completed`, `Failed`, `Cancelled` |
| `Verdict` | varchar(32), nullable | `Accepted`, `WrongAnswer`, `TimeLimitExceeded`, `MemoryLimitExceeded`, `RuntimeError`, `CompilationError` |
| `ExecutionTimeMs`, `MemoryKb` | int, nullable | Highest time and memory over all tests |
| `JudgedAt` | datetime(6), nullable | |
| `RemoteSubmissionRef` | varchar(100), nullable | Remote run ID for an external judge |
| `FailureReason` | varchar(1000), nullable | Why judging failed |
| `CancellationReason`, `CancelledAt`, `CancelledByUserId` | | Set when an organizer cancels a submission |

Indexes: `Status` (judge queue) and (`RegistrationId`, `ProblemId`, `ReceivedAt`) for scoreboards.
Check `CK_Submissions_PracticeHasNoRegistration`: practice submissions have no registration; contest submissions always have one.

### FinalStandings

A frozen copy of the ranking, written when an organizer publishes the final standings.

| Column | Type | Notes |
|---|---|---|
| `RegistrationId` | char(36) | Primary key; FK → `ContestRegistrations` |
| `DisplayName` | varchar(256) | Student or team name at finalization time |
| `Rank` | int, nullable | Empty for disqualified participants |
| `SolvedCount` | int | ≥ 0 |
| `TotalPenalty` | int | ≥ 0 |

### Clarifications

Questions from participants and announcements from organizers.

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `ContestId` | char(36) | FK → `Contests`, cascade |
| `ProblemId` | char(36), nullable | Empty means "General"; set to empty if the problem is deleted |
| `RegistrationId` | char(36), nullable | The asking participant; empty for announcements |
| `AskedByUserId`, `AskedAt` | | |
| `Question` | varchar(2000), nullable | |
| `Answer` | varchar(2000), nullable | |
| `Audience` | varchar(32), nullable | `Asker` or `AllParticipants` |
| `Status` | varchar(32) | `Open`, `Answered` or `Dismissed` |
| `AnsweredByUserId`, `AnsweredAt` | | |

Check `CK_Clarifications_QuestionOrAnnouncement`: a row is either a question (has a registration and a question) or an announcement (no registration, no question, has an answer).

### ParticipantSignals

Fair-play activity recorded while a contest is running.

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `ContestId` | char(36) | FK → `Contests`, cascade |
| `RegistrationId` | char(36) | FK → `ContestRegistrations`, cascade |
| `UserId` | char(36) | The student |
| `Kind` | varchar(32) | `FullscreenExit`, `ExternalPaste` or `WindowLeave` |
| `OccurredAt` | datetime(6) | |
| `DurationSeconds` | int, nullable | Only for `WindowLeave`; at least 3 seconds |

At most 2,000 signals are kept per registration (domain rule).

### Notices

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `Title` | varchar(200) | |
| `Body` | mediumtext | Markdown, up to 20,000 characters |
| `AuthorUserId` | char(36) | FK → `AspNetUsers` |
| `PublishedAt`, `UpdatedAt` | datetime(6) | |
| `PinnedAt` | datetime(6), nullable | Set while the notice is pinned to the top |

### BlogPosts

| Column | Type | Notes |
|---|---|---|
| `Id` | char(36) | Primary key |
| `Title` | varchar(200) | |
| `Summary` | varchar(300) | |
| `Category` | varchar(32) | `Article`, `Tutorial` or `Experience` |
| `Body` | mediumtext | Markdown, up to 50,000 characters |
| `AuthorUserId` | char(36) | FK → `AspNetUsers` |
| `PublishedAt`, `UpdatedAt` | datetime(6) | |

Index (`Category`, `PublishedAt`) supports the category filter.

### Users and roles (ASP.NET Core Identity)

`AspNetUsers` is Identity's user table, extended with these columns:

| Column | Type | Notes |
|---|---|---|
| `FullName` | varchar(200) | |
| `StudentId`, `NormalizedStudentId` | varchar(50) | Students only; the normalized value is unique and is the sign-in name |
| `Batch` | varchar(50) | Students |
| `Department` | varchar(100) | |
| `Designation` | varchar(100) | Organizer club role |
| `Phone` | varchar(20) | Organizers |
| `ApprovalStatus` | varchar(20) | `Pending`, `Approved` or `Rejected` (students) |
| `ApprovalReason` | varchar(500) | Required when rejected (`CK_AspNetUsers_ApprovalReason`) |
| `ApprovalChangedAt`, `ApprovalChangedByUserId` | | |
| `DisabledAt`, `DisabledByUserId` | | Set while an account is disabled |

`AspNetRoles` is seeded with two roles, `Student` and `Organizer`. The other Identity tables (`AspNetUserRoles`, `AspNetUserClaims`, `AspNetUserLogins`, `AspNetUserTokens`, `AspNetRoleClaims`) are standard.

## Delete behaviour

| When this is deleted | What happens |
|---|---|
| Contest (Draft only, without registrations or submissions) | Its problems, test cases, clarifications and signals are deleted with it |
| Problem | Its test cases are deleted; clarifications keep the row with no problem; deletion is refused while submissions exist |
| Team | Its members and its registration are deleted |
| User | Refused while the user owns contest data (restrict) |

## Migration history

| Migration | What it added |
|---|---|
| `InitialCreate` | Contests, problems, test cases, teams, registrations, submissions, final standings, Identity |
| `SeedIdentityRoles` | `Student` and `Organizer` roles |
| `AddTestCaseIsSample` | Sample and hidden test cases |
| `AddPracticeSubmissions` | Practice submissions without a registration |
| `AddClarifications` | Questions and announcements |
| `AddRegistrationStatus` | Withdraw, disqualify and reinstate |
| `AddStudentProfileAndApproval` | Student ID, batch, department and approval |
| `AddStudentAccountDisable` | Disabling accounts |
| `AddOrganizerProfile` | Organizer designation and phone |
| `AddNotices` | Notices |
| `AddBlogPosts` | Blog |
| `AddPracticeLibrary` | Practice library contest |
| `AddProblemClassification` | Difficulty and tags |
| `AddParticipantSignals` | Activity signals |
| `ReplaceAwayWithFullscreenSignals` | Full screen exits replace tab-away signals |
| `AddWindowLeaveSignals` | Window-leave signals with durations |
| `AddContestRules` | Contest-specific rules |
| `AddNoticePinning` | Pinned notices |

## Working with the database

Apply migrations (stop the running API first, because the build locks its files):

```bash
dotnet build src/backend/KYAUCPChapter.API
dotnet ef database update --project src/backend/KYAUCPChapter.Infrastructure --startup-project src/backend/KYAUCPChapter.API --no-build
```

Add a migration after changing the model:

```bash
dotnet build src/backend/KYAUCPChapter.API
dotnet ef migrations add <Name> --project src/backend/KYAUCPChapter.Infrastructure --startup-project src/backend/KYAUCPChapter.API --no-build
```

Always build before `--no-build`: an update that runs on an older build silently skips migrations added after it.
