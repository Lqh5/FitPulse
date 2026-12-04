import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatImage, ChatMessage } from "../types";
import { dataSource } from "../services/dataSource";
import { messageForCode, type StreamEvent } from "../services/sse";

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * 对话流状态机（设计说明 §6.3）
 * idle → thinking → tool_call → text → done | error
 */
export function useChatStream() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionRef = useRef(`session-${Date.now()}`);
  const mountedRef = useRef(true);
  const messagesRef = useRef<ChatMessage[]>([]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const patch = useCallback((id: string, updater: (m: ChatMessage) => ChatMessage) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? updater(m) : m)));
  }, []);

  const run = useCallback(
    async (assistantId: string, message: string, images: ChatImage[]) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setStreamingId(assistantId);

      const onEvent = (event: StreamEvent) => {
        if (!mountedRef.current) return;
        switch (event.type) {
          case "thinking":
            patch(assistantId, (m) => ({ ...m, thinking: event.content }));
            break;
          case "tool_call":
            patch(assistantId, (m) => {
              const list = [...(m.toolCalls ?? [])];
              const runningIndex = list.findIndex((c) => c.tool === event.tool && c.status === "running");
              if (event.status === "running") {
                list.push({
                  id: `tc-${event.tool}-${Date.now()}`,
                  tool: event.tool,
                  label: event.label,
                  status: "running",
                });
              } else if (runningIndex >= 0) {
                list[runningIndex] = {
                  ...list[runningIndex],
                  status: "done",
                  elapsedMs: event.elapsedMs,
                  label: event.label || list[runningIndex].label,
                };
              }
              return { ...m, toolCalls: list, thinking: undefined };
            });
            break;
          case "text":
            patch(assistantId, (m) => ({
              ...m,
              text: m.text + event.content,
              thinking: undefined,
              status: "streaming",
            }));
            break;
          case "card":
            patch(assistantId, (m) => ({ ...m, card: event.data }));
            break;
          case "done":
            patch(assistantId, (m) => ({ ...m, status: "complete", thinking: undefined }));
            setStreamingId(null);
            break;
          case "error":
            patch(assistantId, (m) => ({
              ...m,
              status: "error",
              thinking: undefined,
              errorMessage: event.error.message || messageForCode(event.error.code),
            }));
            setStreamingId(null);
            controller.abort();
            break;
          default:
            break;
        }
      };

      try {
        await dataSource.streamChat({
          message,
          images: images.map((img) => img.url),
          sessionId: sessionRef.current,
          onEvent,
          signal: controller.signal,
        });
        if (mountedRef.current) {
          patch(assistantId, (m) => (m.status === "streaming" ? { ...m, status: "complete" } : m));
        }
      } catch (error) {
        if (isAbortError(error)) {
          // 用户取消或组件卸载：保留已收到的内容，不弹错
          if (mountedRef.current) {
            patch(assistantId, (m) => ({
              ...m,
              status: m.text ? "complete" : "error",
              errorMessage: m.text ? undefined : "已取消本次回答",
            }));
          }
        } else if (mountedRef.current) {
          patch(assistantId, (m) => ({
            ...m,
            status: "error",
            thinking: undefined,
            errorMessage: error instanceof Error ? error.message : "网络开小差了，请重试",
          }));
        }
      } finally {
        if (mountedRef.current) setStreamingId(null);
      }
    },
    [patch]
  );

  const send = useCallback(
    (text: string, images: ChatImage[] = []) => {
      const trimmed = text.trim();
      if (!trimmed && images.length === 0) return;

      const stamp = Date.now();
      const userMessage: ChatMessage = {
        id: `u-${stamp}`,
        role: "user",
        text: trimmed,
        status: "complete",
        images: images.length ? images : undefined,
      };
      const assistantMessage: ChatMessage = {
        id: `a-${stamp}`,
        role: "assistant",
        text: "",
        status: "streaming",
      };

      setMessages((prev) => [...prev, userMessage, assistantMessage]);
      void run(assistantMessage.id, trimmed, images);
    },
    [run]
  );

  const retry = useCallback(
    (assistantId: string) => {
      const previous = messagesRef.current;
      const index = previous.findIndex((m) => m.id === assistantId);
      if (index < 0) return;
      const userMessage = [...previous.slice(0, index)].reverse().find((m) => m.role === "user");
      if (!userMessage) return;

      setMessages((list) =>
        list.map((m) =>
          m.id === assistantId
            ? { ...m, text: "", card: undefined, toolCalls: [], status: "streaming" as const, errorMessage: undefined }
            : m
        )
      );
      void run(assistantId, userMessage.text, userMessage.images ?? []);
    },
    [run]
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages([]);
    setStreamingId(null);
    sessionRef.current = `session-${Date.now()}`;
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return { messages, streamingId, send, retry, reset, stop };
}
