import type { StudentRow } from "../students/studentsApi";
import { csvCell } from "./participantsCsv";

const headers = ["Name", "Student ID", "Batch", "Department", "Status", "Disabled"];

export function studentsCsv(rows: StudentRow[]): string {
  const lines = rows.map((student) =>
    [student.fullName, student.studentId ?? "", student.batch ?? "", student.department ?? "", student.approvalStatus, student.isDisabled ? "Yes" : "No"]
      .map(csvCell)
      .join(","),
  );
  return [headers.join(","), ...lines].join("\r\n") + "\r\n";
}
