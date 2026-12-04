import { useEffect, useRef } from "react";
import type { ChatImage } from "../../types";
import { ACCEPTED_IMAGE_TYPES } from "../../services/image";
import Icon from "../common/Icon";

interface ChatInputProps {
  text: string;
  onTextChange: (value: string) => void;
  images: ChatImage[];
  onAddFiles: (files: File[]) => void;
  onRemoveImage: (id: string) => void;
  onSend: () => void;
  /** 正在发送 / 流式输出中 */
  busy?: boolean;
}

/** 自增高输入框 + 图片选择（设计说明 §5.3.3） */
export default function ChatInput({
  text,
  onTextChange,
  images,
  onAddFiles,
  onRemoveImage,
  onSend,
  busy = false,
}: ChatInputProps) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // 自增高：1 行起，最多 4 行（约 96 px）
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }, [text]);

  const canSend = (text.trim().length > 0 || images.length > 0) && !busy;

  const submit = () => {
    if (!canSend) return;
    onSend();
  };

  return (
    <div className="border-t border-gray-100 bg-white px-3 pb-2 pt-2.5">
      {images.length > 0 && (
        <div className="mb-2 flex gap-2 overflow-x-auto no-scrollbar">
          {images.map((img) => (
            <div key={img.id} className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-gray-100">
              <img src={img.url} alt={img.name || "待发送图片"} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => onRemoveImage(img.id)}
                aria-label={`移除图片 ${img.name}`}
                className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <Icon name="close" className="h-3 w-3" strokeWidth={2.4} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-label="选择图片"
          className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600 focus:outline-none focus:ring-2 focus:ring-brand-300"
        >
          <Icon name="camera" />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES}
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) onAddFiles(files);
            e.target.value = "";
          }}
        />

        <textarea
          ref={areaRef}
          rows={1}
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          onKeyDown={(e) => {
            const finePointer = window.matchMedia("(pointer: fine)").matches;
            if (e.key === "Enter" && !e.shiftKey && finePointer) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="问问教练，比如「深蹲怎么做」"
          aria-label="输入消息"
          className="max-h-24 min-h-[38px] flex-1 resize-none rounded-2xl bg-gray-100 px-3.5 py-2.5 text-[14px] leading-relaxed text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
        />

        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label="发送"
          className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-500 text-white transition active:scale-95 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400 motion-reduce:active:scale-100"
        >
          {busy ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
          ) : (
            <Icon name="send" className="h-4 w-4 translate-x-[1px]" />
          )}
        </button>
      </div>
    </div>
  );
}
