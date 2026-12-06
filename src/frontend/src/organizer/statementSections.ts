export interface StatementSections {
  legend: string;
  input: string;
  output: string;
  constraints: string;
  note: string;
}

export const emptySections: StatementSections = { legend: "", input: "", output: "", constraints: "", note: "" };

const headings: { key: Exclude<keyof StatementSections, "legend">; title: string; pattern: RegExp }[] = [
  { key: "input", title: "Input", pattern: /^input( format)?$/i },
  { key: "output", title: "Output", pattern: /^output( format)?$/i },
  { key: "constraints", title: "Constraints", pattern: /^constraints$/i },
  { key: "note", title: "Note", pattern: /^notes?$/i },
];

export function composeStatement(sections: StatementSections): string {
  const parts = [sections.legend.trim()];
  for (const { key, title } of headings) {
    const text = sections[key].trim();
    if (text) {
      parts.push(`## ${title}\n${text}`);
    }
  }

  return parts.filter(Boolean).join("\n\n");
}

export function parseStatement(statement: string): StatementSections {
  const sections: StatementSections = { ...emptySections };
  let current: keyof StatementSections = "legend";
  const buffers: Record<keyof StatementSections, string[]> = { legend: [], input: [], output: [], constraints: [], note: [] };

  for (const line of statement.replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    const match = heading ? headings.find((candidate) => candidate.pattern.test(heading[1]!)) : undefined;
    if (match && buffers[match.key].length === 0) {
      current = match.key;
      continue;
    }

    buffers[current].push(line);
  }

  for (const key of Object.keys(buffers) as (keyof StatementSections)[]) {
    sections[key] = buffers[key].join("\n").trim();
  }

  return sections;
}
