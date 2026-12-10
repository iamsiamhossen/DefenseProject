import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { StudentProfileView } from "../students/StudentProfileView";
import { studentsApi, type StudentProfile } from "../students/studentsApi";
import { OrganizerAccountPage } from "../organizer/OrganizerAccountPage";
import { useAuth } from "./AuthContext";
import { ChangePasswordForm } from "./ChangePasswordForm";

export function AccountPage() {
  const { state } = useAuth();
  if (state.status !== "authenticated") {
    return null;
  }

  return state.user.roles.includes("Student") ? <OwnProfile /> : <OrganizerAccountPage />;
}

function OwnProfile() {
  const { state, reload } = useApiData(() => studentsApi.myProfile(), []);

  if (state.status === "loading") {
    return <LoadingState label="Loading your profile" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} />;
  }

  return (
    <section>
      <StudentProfileView profile={state.data} notice={<ApprovalNotice profile={state.data} />} />
      <section aria-labelledby="password-heading" className="mt-10 border-t border-rule pt-6">
        <h2 id="password-heading" className="text-base font-semibold">
          Password
        </h2>
        <p className="mt-1 text-sm text-muted">Change the password you sign in with. You need your current password.</p>
        <div className="mt-4">
          <ChangePasswordForm />
        </div>
      </section>
    </section>
  );
}

export function ApprovalNotice({ profile }: { profile: Pick<StudentProfile, "approvalStatus" | "approvalReason"> }) {
  if (profile.approvalStatus === "Pending") {
    return (
      <Alert tone="notice">
        <p className="font-semibold">Waiting for organizer approval</p>
        <p className="mt-0.5 text-sm text-muted">
          An organizer checks every new account against the student ID. Until then you can't register for contests, join a team or practise.
        </p>
      </Alert>
    );
  }

  if (profile.approvalStatus === "Rejected") {
    return (
      <Alert tone="error">
        <p className="font-semibold">An organizer didn't approve your account</p>
        <p className="mt-0.5 text-sm text-ink">{profile.approvalReason}</p>
        <p className="mt-1 text-sm text-muted">Talk to a club organizer if you think this is a mistake.</p>
      </Alert>
    );
  }

  return null;
}
