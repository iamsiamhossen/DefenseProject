import { Check, Copy } from "lucide-react";
import { isValidElement, memo, useState, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import { rehypePlugins, remarkPlugins } from "../statements/Statement";

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}

function textOf(node: HastNode): string {
  return node.type === "text" ? (node.value ?? "") : (node.children ?? []).map(textOf).join("");
}

function headingIds() {
  return (tree: HastNode) => {
    const used = new Map<string, number>();
    const walk = (node: HastNode) => {
      if (node.type === "element" && (node.tagName === "h2" || node.tagName === "h3")) {
        const base = slugify(textOf(node));
        const count = used.get(base) ?? 0;
        used.set(base, count + 1);
        node.properties = { ...node.properties, id: count === 0 ? base : `${base}-${count + 1}` };
        return;
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}

const articleRehypePlugins = [headingIds, ...(rehypePlugins ?? [])];

const languageNames: Record<string, string> = { cpp: "C++", c: "C", java: "Java", python: "Python", py: "Python", js: "JavaScript", ts: "TypeScript", text: "Text" };

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const code = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children : null;
  const language = /language-(\w+)/.exec(code?.props.className ?? "")?.[1];
  const source = String(code?.props.children ?? "").replace(/\n$/, "");

  async function copy() {
    try {
      await navigator.clipboard.writeText(source);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <figure className="code-block">
      <figcaption className="flex items-center justify-between gap-3 border-b border-code-rule px-4 py-1.5 text-xs text-code-ink/70">
        <span>{language ? (languageNames[language] ?? language) : "Code"}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-code-ink/80 hover:bg-code-strong/10 hover:text-code-strong"
        >
          {copied ? <Check aria-hidden="true" className="size-3.5" /> : <Copy aria-hidden="true" className="size-3.5" />}
          {copied ? "Copied" : "Copy code"}
        </button>
      </figcaption>
      <pre>{children}</pre>
    </figure>
  );
}

const components: Components = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  a: ({ href, children }) => {
    const external = typeof href === "string" && /^https?:/.test(href);
    return (
      <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
        {external && <span className="sr-only"> (opens in a new tab)</span>}
      </a>
    );
  },
};

export const ReadingArticle = memo(function ReadingArticle({ text }: { text: string }) {
  return (
    <div className="statement reading">
      <Markdown remarkPlugins={remarkPlugins} rehypePlugins={articleRehypePlugins} components={components}>
        {text}
      </Markdown>
    </div>
  );
});
