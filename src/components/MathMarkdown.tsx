// src/components/MathMarkdown.tsx
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";

/** Normalize LaTeX delimiters that models like DeepSeek commonly emit. */
function normalizeMath(content: string): string {
  return content
    // \(...\) → $...$
    .replace(/\\\((.+?)\\\)/gs, (_, m) => `$${m}$`)
    // \[...\] → $$...$$
    .replace(/\\\[(.+?)\\\]/gs, (_, m) => `$$${m}$$`);
}

interface Props {
  children: string;
  className?: string;
}

export function MathMarkdown({ children, className }: Props) {
  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkMath, remarkGfm]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
      >
        {normalizeMath(children)}
      </ReactMarkdown>
    </div>
  );
}
