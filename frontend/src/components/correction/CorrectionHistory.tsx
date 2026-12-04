import type { CorrectionHistoryItem, Severity } from "../../types";
import { formatMonthDay } from "../../utils/date";
import Skeleton from "../common/Skeleton";
import Icon from "../common/Icon";

const SEVERITY_DOT: Record<Severity, string> = {
  severe: "bg-red-500",
  moderate: "bg-amber-400",
  mild: "bg-gray-300",
};

interface CorrectionHistoryProps {
  items: CorrectionHistoryItem[];
  loading: boolean;
  activeId?: string;
  onOpen: (id: string) => void;
}

export default function CorrectionHistory({ items, loading, activeId, onOpen }: CorrectionHistoryProps) {
  if (loading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    );
  }

  if (items.length === 0) {
    return <p className="py-6 text-center text-[11px] text-gray-400">还没有纠错记录，上传第一张照片试试</p>;
  }

  return (
    <ul className="divide-y divide-gray-50 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onOpen(item.id)}
            className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-300 ${
              activeId === item.id ? "bg-brand-50/60" : ""
            }`}
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[item.topSeverity]}`} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] text-gray-800">{item.exerciseName}纠错</span>
              <span className="mt-0.5 block text-[10px] text-gray-400">
                {formatMonthDay(item.createdAt)}
              </span>
            </span>
            <Icon name="chevron" className="h-4 w-4 rotate-[-90deg] text-gray-300" />
          </button>
        </li>
      ))}
    </ul>
  );
}
