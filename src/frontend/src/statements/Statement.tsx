import "katex/dist/katex.min.css";
import Markdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

export const remarkPlugins = [remarkGfm, remarkMath, remarkBreaks];
export const rehypePlugins: Parameters<typeof Markdown>[0]["rehypePlugins"] = [[rehypeKatex, { throwOnError: false, strict: "ignore", trust: false }]];

export function Statement({ text, framed = true }: { text: string; framed?: boolean }) {
  return (
    <div className={framed ? "statement mt-3 max-w-prose card px-5 py-4" : "statement statement-problem"}>
      <Markdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins}>
        {text}
      </Markdown>
    </div>
  );
}
