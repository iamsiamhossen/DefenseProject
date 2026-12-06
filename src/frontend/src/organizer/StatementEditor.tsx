import { TextArea } from "../components/TextField";
import { fieldLimits } from "../fieldLimits";
import { Statement } from "../statements/Statement";
import { composeStatement, type StatementSections } from "./statementSections";

const fields: { key: keyof StatementSections; label: string; hint: string; rows: number; required?: boolean }[] = [
  { key: "legend", label: "Legend", hint: "The story and the task: what is given and what must be computed. Define every symbol you use.", rows: 7, required: true },
  { key: "input", label: "Input format", hint: "What each line of the input contains, in order.", rows: 4 },
  { key: "output", label: "Output format", hint: "Exactly what to print, including the format of each line.", rows: 3 },
  { key: "constraints", label: "Constraints", hint: "One per line, for example - $1 \\le n \\le 10^5$", rows: 3 },
  { key: "note", label: "Note", hint: "Optional. Hints, an explanation of the samples, or pitfalls such as 64-bit overflow.", rows: 3 },
];

const cheatSheet: [string, string][] = [
  ["Inline math", "$a_i \\le 10^9$"],
  ["Formula on its own line", "$$ \\sum_{i=1}^{n} a_i $$"],
  ["Code or exact output", "`YES`"],
  ["Bullet list", "- first item"],
  ["Bold", "**important**"],
];

export function StatementEditor({ sections, onChange, errors }: { sections: StatementSections; onChange: (sections: StatementSections) => void; errors?: string[] }) {
  const statement = composeStatement(sections);
  const over = statement.length > fieldLimits.problemStatement;
  const missingFormats = sections.legend.trim() !== "" && (sections.input.trim() === "" || sections.output.trim() === "");

  return (
    <section aria-labelledby="statement-heading" className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-5">
        <div>
          <h2 id="statement-heading" className="text-lg font-semibold">
            Statement
          </h2>
          <p className="mt-1 text-sm text-muted">
            Written in Markdown with math. Each part becomes its own section on the problem page, in this order.
          </p>
        </div>
        {fields.map((field) => (
          <TextArea
            key={field.key}
            label={field.label}
            hint={field.hint}
            required={field.required}
            rows={field.rows}
            value={sections[field.key]}
            onChange={(event) => onChange({ ...sections, [field.key]: event.target.value })}
            errors={field.key === "legend" ? errors : undefined}
          />
        ))}
        <details className="rounded-lg border border-rule bg-surface-2 px-4 py-2 text-sm">
          <summary className="cursor-pointer font-medium">Formatting help</summary>
          <dl className="mt-2 grid gap-x-4 gap-y-1.5 pb-1 sm:grid-cols-[auto_1fr]">
            {cheatSheet.map(([term, example]) => (
              <div key={term} className="contents">
                <dt className="text-muted">{term}</dt>
                <dd>
                  <code className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-xs">{example}</code>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
      <div className="lg:sticky lg:top-20 lg:self-start">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold">Preview</h3>
          <p className={`text-xs tabular-nums ${over ? "font-semibold text-danger" : "text-muted"}`}>
            {statement.length.toLocaleString()} / {fieldLimits.problemStatement.toLocaleString()} characters
          </p>
        </div>
        <div id="statement-preview" role="region" aria-label="Statement preview" className="mt-2 max-h-[calc(100dvh-8rem)] overflow-y-auto card px-5 py-5">
          {statement ? <Statement text={statement} framed={false} /> : <p className="text-sm text-muted">Start with the legend to see the statement here.</p>}
        </div>
        {missingFormats && <p className="mt-2 text-sm text-verdict-limit">Add an input and an output format so participants know exactly what to read and print.</p>}
      </div>
    </section>
  );
}
