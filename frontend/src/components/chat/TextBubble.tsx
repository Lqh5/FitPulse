import type { ReactNode } from "react";

interface TextBubbleProps {
  role: "user" | "assistant";
  content: string;
  status?: "streaming" | "complete" | "error";
}

/** 行内语法：**粗体** 与 `行内代码`，不渲染 HTML（设计说明 §5.3.2） */
function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-black/5 px-1 py-0.5 text-[0.92em]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function renderMarkdownLite(content: string): ReactNode {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let list: string[] = [];

  const flushList = (key: number) => {
    if (!list.length) return;
    blocks.push(
      <ul key={`ul-${key}`} className="my-1.5 space-y-1 pl-4">
        {list.map((item, i) => (
          <li key={i} className="list-disc marker:text-current/50">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    list = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trimEnd();
    const bullet = line.match(/^\s*[-•]\s+(.*)$/);
    if (bullet) {
      list.push(bullet[1]);
      return;
    }
    flushList(index);
    if (!line.trim()) return;
    blocks.push(
      <p key={`p-${index}`} className="whitespace-pre-wrap">
        {renderInline(line)}
      </p>
    );
  });
  flushList(lines.length);

  return <div className="space-y-1">{blocks}</div>;
}

export default function TextBubble({ role, content, status = "complete" }: TextBubbleProps) {
  const isUser = role === "user";

  if (isUser) {
    return (
      <div className="chat-bubble-user text-[15px] leading-relaxed shadow-sm">
        <div className="whitespace-pre-wrap break-words">{content}</div>
      </div>
    );
  }

  return (
    <div className="chat-bubble-agent text-[15px] leading-relaxed text-gray-800 shadow-sm">
      {content ? renderMarkdownLite(content) : <span className="text-gray-400">正在思考…</span>}
      {status === "streaming" && content && <span className="stream-caret" aria-hidden />}
    </div>
  );
}
