import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../../types";
import TextBubble from "./TextBubble";
import CardBubble from "./CardBubble";
import ToolCallChip from "./ToolCallChip";
import WelcomeCard from "./WelcomeCard";
import Icon from "../common/Icon";

interface MessageListProps {
  messages: ChatMessage[];
  streamingId: string | null;
  onRetry: (messageId: string) => void;
  onAsk: (prompt: string) => void;
  onOpenImage?: (url: string) => void;
}

/** 距底部小于 80px 时才跟随滚动，避免用户翻历史时被拽回（设计说明 §5.3.1） */
const FOLLOW_THRESHOLD = 80;

function TypingDots() {
  return (
    <div className="chat-bubble-agent flex items-center gap-1 py-3.5 shadow-sm" aria-label="教练正在输入">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-300"
          style={{ animationDelay: `${i * 140}ms` }}
        />
      ))}
    </div>
  );
}

export default function MessageList({ messages, streamingId, onRetry, onAsk, onOpenImage }: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAtBottom(distance < FOLLOW_THRESHOLD);
  }, []);

  // 流式增量每来一次 messages 就换新引用，这里顺带跟随滚动
  useEffect(() => {
    if (atBottom) scrollToBottom();
  }, [messages, atBottom, scrollToBottom]);

  return (
    <div className="relative flex-1 overflow-hidden">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto overscroll-contain px-4 pb-4 pt-3 no-scrollbar"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col justify-center pb-10">
            <WelcomeCard />
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((m) => {
              const isUser = m.role === "user";
              return (
                <div key={m.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"} gap-1.5`}>
                  {!isUser && m.toolCalls && m.toolCalls.length > 0 && (
                    <div className="flex flex-col gap-1">
                      {m.toolCalls.map((call) => (
                        <ToolCallChip key={call.id} call={call} />
                      ))}
                    </div>
                  )}

                  {m.images && m.images.length > 0 && (
                    <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
                      {m.images.map((img) => (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => onOpenImage?.(img.url)}
                          className="overflow-hidden rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-400"
                          aria-label={`查看图片 ${img.name}`}
                        >
                          <img src={img.url} alt={img.name} className="h-24 w-24 object-cover" />
                        </button>
                      ))}
                    </div>
                  )}

                  {isUser ? (
                    m.text && <TextBubble role="user" content={m.text} />
                  ) : m.text || m.card ? (
                    <>
                      {m.text ? (
                        <TextBubble
                          role="assistant"
                          content={m.text}
                          status={m.status === "streaming" ? "streaming" : "complete"}
                        />
                      ) : null}
                      {m.card && <div className="w-full max-w-[92%]"><CardBubble card={m.card} onAsk={onAsk} /></div>}
                    </>
                  ) : m.status === "streaming" ? (
                    <div className="flex flex-col gap-1">
                      {m.thinking && <p className="px-1 text-[11px] text-gray-400">{m.thinking}</p>}
                      <TypingDots />
                    </div>
                  ) : null}

                  {m.status === "error" && (
                    <div
                      role="alert"
                      className="flex max-w-[85%] items-center gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-[11px] text-red-700"
                    >
                      <span>{m.errorMessage ?? "回答中断了"}</span>
                      <button
                        type="button"
                        onClick={() => onRetry(m.id)}
                        className="shrink-0 rounded-full border border-red-200 px-2 py-0.5 font-medium hover:bg-red-100"
                      >
                        重试
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!atBottom && messages.length > 0 && (
        <button
          type="button"
          onClick={() => {
            scrollToBottom(true);
            setAtBottom(true);
          }}
          className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-gray-200 bg-white/95 px-3 py-1 text-[11px] text-gray-600 shadow-md backdrop-blur"
        >
          <Icon name="chevron" className="h-3 w-3" />
          回到最新
        </button>
      )}
    </div>
  );
}
