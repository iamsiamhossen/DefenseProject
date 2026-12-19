import { Navigate, type RouteObject } from "react-router";
import { AccountPage } from "./auth/AccountPage";
import { GuestOnly, RequireAuth } from "./auth/guards";
import { RegisterPage } from "./auth/RegisterPage";
import { SignInPage } from "./auth/SignInPage";
import { BlogListPage } from "./blog/BlogListPage";
import { BlogPostFormPage } from "./blog/BlogPostFormPage";
import { BlogPostPage } from "./blog/BlogPostPage";
import { ClarificationsPage } from "./clarifications/ClarificationsPage";
import { OrganizerClarificationsPage } from "./clarifications/OrganizerClarificationsPage";
import { StatusPage } from "./components/StatusPage";
import { ContestDetailsPage } from "./contests/ContestDetailsPage";
import { ContestListPage } from "./contests/ContestListPage";
import { ContestHistoryPage } from "./history/ContestHistoryPage";
import { HomePage } from "./home/HomePage";
import { PrivacyPage } from "./home/PrivacyPage";
import { LeaderboardPage } from "./leaderboard/LeaderboardPage";
import { NoticeFormPage } from "./notices/NoticeFormPage";
import { NoticeListPage } from "./notices/NoticeListPage";
import { NoticePage } from "./notices/NoticePage";
import { AppLayout } from "./layout/AppLayout";
import { ContestFormPage } from "./organizer/ContestFormPage";
import { JudgingMonitorPage } from "./organizer/JudgingMonitorPage";
import { LiveOperationsPage } from "./organizer/LiveOperationsPage";
import { OrganizerContestPage } from "./organizer/OrganizerContestPage";
import { OrganizerContestsPage } from "./organizer/OrganizerContestsPage";
import { OrganizerScoreboardPage } from "./organizer/OrganizerScoreboardPage";
import { OrganizerSubmissionsPage } from "./organizer/OrganizerSubmissionsPage";
import { StudentAccountsPage } from "./organizer/StudentAccountsPage";
import { StudentProfilePage } from "./organizer/StudentProfilePage";
import { ProblemFormPage } from "./organizer/ProblemFormPage";
import { ProblemPage } from "./organizer/ProblemPage";
import { PracticePage } from "./practice/PracticePage";
import { CopyGymProblemPage } from "./organizer/CopyGymProblemPage";
import { ContestProblemPage } from "./problems/ContestProblemPage";
import { ContestProblemsPage } from "./problems/ContestProblemsPage";
import { BigScreenPage } from "./scoreboard/BigScreenPage";
import { ScoreboardPage } from "./scoreboard/ScoreboardPage";
import { ContestSubmissionsPage } from "./submissions/ContestSubmissionsPage";
import { SubmissionPage } from "./submissions/SubmissionPage";

export const routes: RouteObject[] = [
  { path: "contests/:contestId/scoreboard/screen", element: <BigScreenPage /> },
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "sign-in", element: <GuestOnly><SignInPage /></GuestOnly> },
      { path: "register", element: <GuestOnly><RegisterPage /></GuestOnly> },
      { path: "privacy", element: <PrivacyPage /> },
      { path: "leaderboard", element: <LeaderboardPage /> },
      { path: "blog", element: <BlogListPage /> },
      { path: "blog/:postId", element: <BlogPostPage /> },
      { path: "organizer/blog/new", element: <RequireAuth role="Organizer"><BlogPostFormPage /></RequireAuth> },
      { path: "organizer/blog/:postId/edit", element: <RequireAuth role="Organizer"><BlogPostFormPage /></RequireAuth> },
      { path: "gym", element: <PracticePage /> },
      { path: "notices", element: <NoticeListPage /> },
      { path: "notices/:noticeId", element: <NoticePage /> },
      { path: "organizer/notices/new", element: <RequireAuth role="Organizer"><NoticeFormPage /></RequireAuth> },
      { path: "organizer/notices/:noticeId/edit", element: <RequireAuth role="Organizer"><NoticeFormPage /></RequireAuth> },
      { path: "account", element: <RequireAuth><AccountPage /></RequireAuth> },
      { path: "contests", element: <ContestListPage /> },
      { path: "my-contests", element: <RequireAuth role="Student"><ContestHistoryPage /></RequireAuth> },
      { path: "contests/:contestId", element: <ContestDetailsPage /> },
      { path: "contests/:contestId/problems", element: <ContestProblemsPage /> },
      { path: "contests/:contestId/scoreboard", element: <ScoreboardPage /> },
      { path: "contests/:contestId/problems/:problemId", element: <RequireAuth role="Student"><ContestProblemPage /></RequireAuth> },
      { path: "contests/:contestId/clarifications", element: <RequireAuth role="Student"><ClarificationsPage /></RequireAuth> },
      { path: "contests/:contestId/submissions", element: <RequireAuth role="Student"><ContestSubmissionsPage /></RequireAuth> },
      { path: "contests/:contestId/submissions/:submissionId", element: <RequireAuth role="Student"><SubmissionPage /></RequireAuth> },
      { path: "organizer", element: <RequireAuth role="Organizer"><Navigate to="/" replace /></RequireAuth> },
      { path: "organizer/students", element: <RequireAuth role="Organizer"><StudentAccountsPage /></RequireAuth> },
      { path: "organizer/students/:studentId", element: <RequireAuth role="Organizer"><StudentProfilePage /></RequireAuth> },
      { path: "organizer/judging", element: <RequireAuth role="Organizer"><JudgingMonitorPage /></RequireAuth> },
      { path: "organizer/contests", element: <RequireAuth role="Organizer"><OrganizerContestsPage /></RequireAuth> },
      { path: "organizer/contests/new", element: <RequireAuth role="Organizer"><ContestFormPage /></RequireAuth> },
      { path: "organizer/contests/:contestId", element: <RequireAuth role="Organizer"><OrganizerContestPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/edit", element: <RequireAuth role="Organizer"><ContestFormPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/scoreboard", element: <RequireAuth role="Organizer"><OrganizerScoreboardPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/live", element: <RequireAuth role="Organizer"><LiveOperationsPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/clarifications", element: <RequireAuth role="Organizer"><OrganizerClarificationsPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/submissions", element: <RequireAuth role="Organizer"><OrganizerSubmissionsPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/problems/new/gym", element: <RequireAuth role="Organizer"><CopyGymProblemPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/problems/new/:type", element: <RequireAuth role="Organizer"><ProblemFormPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/problems/:problemId", element: <RequireAuth role="Organizer"><ProblemPage /></RequireAuth> },
      { path: "organizer/contests/:contestId/problems/:problemId/edit", element: <RequireAuth role="Organizer"><ProblemFormPage /></RequireAuth> },
      { path: "organizer/gym/problems/new/internal", element: <RequireAuth role="Organizer"><ProblemFormPage /></RequireAuth> },
      { path: "organizer/gym/problems/new/toph", element: <Navigate to="/organizer/gym/problems/new/internal" replace /> },
      { path: "organizer/gym/problems/:problemId", element: <RequireAuth role="Organizer"><ProblemPage /></RequireAuth> },
      { path: "organizer/gym/problems/:problemId/edit", element: <RequireAuth role="Organizer"><ProblemFormPage /></RequireAuth> },
      { path: "*", element: <StatusPage title="Page not found" message="The page you're looking for doesn't exist or has moved." /> },
    ],
  },
];
