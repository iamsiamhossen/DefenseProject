export type ProblemDifficulty = "Easy" | "Medium" | "Hard";

export const difficulties: ProblemDifficulty[] = ["Easy", "Medium", "Hard"];

export const difficultyClasses: Record<ProblemDifficulty, string> = {
  Easy: "text-success",
  Medium: "text-verdict-limit",
  Hard: "text-danger",
};

export const problemTags = {
  Math: "Math",
  Implementation: "Implementation",
  Strings: "Strings",
  Sorting: "Sorting",
  Greedy: "Greedy",
  BruteForce: "Brute force",
  NumberTheory: "Number theory",
  BinarySearch: "Binary search",
  TwoPointers: "Two pointers",
  PrefixSums: "Prefix sums",
  DynamicProgramming: "Dynamic programming",
  Graphs: "Graphs",
  Trees: "Trees",
  DfsBfs: "DFS / BFS",
  ShortestPaths: "Shortest paths",
  DataStructures: "Data structures",
  Bitmasks: "Bitmasks",
  Combinatorics: "Combinatorics",
  Geometry: "Geometry",
} as const;

export type ProblemTag = keyof typeof problemTags;

export const tagOrder = Object.keys(problemTags) as ProblemTag[];

export function formatAcceptance(accepted: number, judged: number): string {
  return judged === 0 ? "–" : `${((accepted / judged) * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
}
