import { useState } from "react";
import type { ToolCallInfo } from "../../types";
import Icon from "../common/Icon";

export default function ToolCallChip({ call }: { call: ToolCallInfo }) {
  const [open, setOpen] = useState(false);
  const running = call.status === "running";

  return (
    <div className="inline-flex max-w-full flex-col">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] text-gray-500 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
      >
        <Icon name="spark" className={`h-3.5 w-3.5 ${running ? "animate-spin text-brand-500" : "text-gray-400"}`} />
        <span className="truncate">{call.label}</span>
        <span className="text-gray-300">·</span>
        <span>{running ? "进行中" : call.elapsedMs ? `${(call.elapsedMs / 1000).toFixed(1)}s` : "完成"}</span>
        <Icon name="chevron" className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-1 rounded-lg border border-gray-100 bg-white px-2.5 py-2 text-[11px] text-gray-500 shadow-sm">
          <p>
            工具：<code className="rounded bg-gray-100 px-1 py-0.5 text-gray-700">{call.tool}</code>
          </p>
          <p className="mt-1">
            状态：{running ? "调用中" : "已返回"}
            {call.elapsedMs ? `（耗时 ${call.elapsedMs} ms）` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
