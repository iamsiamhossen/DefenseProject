export const fieldLimits = {
  fullName: 200,
  studentId: 50,
  email: 256,
  batch: 50,
  department: 100,
  approvalReason: 500,
  designation: 100,
  phone: 20,
  contestTitle: 200,
  contestRules: 4_000,
  problemLabel: 10,
  problemTitle: 200,
  problemStatement: 50_000,
  sampleTestText: 10_000,
  hiddenTestTextBytes: 1_048_576,
  tophProblemId: 100,
  tophProblemUrl: 500,
  teamName: 100,
  inviteCode: 32,
  sourceCodeBytes: 65_536,
  customInputBytes: 65_536,
  cancellationReason: 500,
  noticeTitle: 200,
  noticeBody: 20_000,
  blogTitle: 200,
  blogSummary: 300,
  blogBody: 50_000,
  passwordMinimum: 8,
  passwordMaximum: 15,
} as const;

export const passwordRuleHint = `Use ${fieldLimits.passwordMinimum} to ${fieldLimits.passwordMaximum} characters with at least one uppercase letter, one lowercase letter and one digit.`;

const encoder = new TextEncoder();

export function utf8Length(text: string): number {
  return encoder.encode(text).length;
}

export function hiddenTestTextErrors(text: string): string[] | undefined {
  return utf8Length(text) > fieldLimits.hiddenTestTextBytes ? ["Hidden test data can be at most 1 MB."] : undefined;
}

export function isDigitsOnly(text: string): boolean {
  return /^[0-9]+$/.test(text);
}

export const problemLimits = {
  minimumTimeLimitMs: 1_000,
  maximumTimeLimitMs: 15_000,
  minimumMemoryMb: 16,
  maximumMemoryMb: 512,
} as const;
