import type { CorrectionReport, Severity } from "../../types";
import { formatMonthDayTime } from "../../utils/date";
import IssueCard from "./IssueCard";

const WEIGHT: Record<Severity, number> = { severe: 3, moderate: 2, mild: 1 };

interface CorrectionResultProps {
  report: CorrectionReport;
  fallbackImage?: string;
}

/** 结果卡：整体评价 + 问题列表（按严重程度排序）+ 安全提示常驻（设计说明 §3.4.3） */
export default function CorrectionResult({ report, fallbackImage }: CorrectionResultProps) {
  const issues = [...report.issues].sort((a, b) => WEIGHT[b.severity] - WEIGHT[a.severity]);

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-1.5">
          <span aria-hidden>🧍</span>
          <h2 className="text-[13px] font-semibold text-gray-800">整体评价</h2>
          <span className="ml-auto text-[10px] text-gray-400">{report.exerciseName}</span>
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-gray-700">{report.overallAssessment}</p>
        <p className="mt-2 text-[10px] text-gray-400">
          {formatMonthDayTime(report.createdAt)}
          {" · "}
          共 {report.issues.length} 处问题
        </p>
      </section>

      <div className="space-y-2">
        {issues.map((issue) => (
          <IssueCard key={issue.id} issue={issue} fallbackImage={fallbackImage} />
        ))}
      </div>

      {report.safetyNote && (
        <div
          role="note"
          className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-900"
        >
          <span aria-hidden>⚠️</span>
          <span>
            <strong className="font-semibold">安全提示：</strong>
            {report.safetyNote}
          </span>
        </div>
      )}

      <p className="text-center text-[10px] leading-relaxed text-gray-400">
        以上为依据知识库给出的参考建议，不替代医生或专业教练的诊断
      </p>
    </div>
  );
}
