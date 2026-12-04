import { useState } from "react";
import type { CorrectionIssue, Severity } from "../../types";
import Icon from "../common/Icon";

export const SEVERITY_LABEL: Record<Severity, string> = {
  severe: "严重",
  moderate: "中度",
  mild: "轻微",
};

const SEVERITY_STYLE: Record<Severity, { bar: string; badge: string; dot: string }> = {
  severe: { bar: "border-l-red-500", badge: "bg-red-50 text-red-700", dot: "bg-red-500" },
  moderate: { bar: "border-l-amber-400", badge: "bg-amber-50 text-amber-700", dot: "bg-amber-400" },
  mild: { bar: "border-l-gray-300", badge: "bg-gray-100 text-gray-600", dot: "bg-gray-400" },
};

interface IssueCardProps {
  issue: CorrectionIssue;
  /** 缺省参考图时用动作示意占位 */
  fallbackImage?: string;
}

export default function IssueCard({ issue, fallbackImage }: IssueCardProps) {
  const [open, setOpen] = useState(false);
  const style = SEVERITY_STYLE[issue.severity];
  const reference = issue.reference ?? fallbackImage;

  return (
    <div className={`rounded-xl border border-gray-100 border-l-4 ${style.bar} bg-white p-3 shadow-sm`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 text-left focus:outline-none"
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden />
        <span className="text-[13px] font-semibold text-gray-800">{issue.bodyPart}</span>
        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${style.badge}`}>
          {SEVERITY_LABEL[issue.severity]}
        </span>
        <Icon name="chevron" className={`ml-auto h-4 w-4 shrink-0 text-gray-300 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <p className="mt-2 text-[12px] leading-relaxed text-gray-600">
        <span className="text-gray-400">问题：</span>
        {issue.problem}
      </p>
      <p className="mt-1.5 flex gap-1 text-[12px] leading-relaxed text-gray-700">
        <span className="shrink-0 text-green-600" aria-hidden>✓</span>
        <span>
          <span className="text-gray-400">纠正：</span>
          {issue.correction}
        </span>
      </p>

      {open && reference && (
        <div className="mt-2.5 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
          <img
            src={reference}
            alt={`${issue.bodyPart}问题参考示意图`}
            loading="lazy"
            className="aspect-[4/3] w-full object-cover"
          />
          <p className="px-2 py-1.5 text-[10px] text-gray-400">参考示意图 · 来自知识库</p>
        </div>
      )}
    </div>
  );
}
