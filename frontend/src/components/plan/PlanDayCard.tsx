import { useState } from "react";
import type { PlanDay } from "../../types";
import PlanExerciseItem from "./PlanExerciseItem";
import Icon from "../common/Icon";

export const WEEKDAY_LABEL: Record<number, string> = {
  1: "周一",
  2: "周二",
  3: "周三",
  4: "周四",
  5: "周五",
  6: "周六",
  7: "周日",
};

interface PlanDayCardProps {
  day: PlanDay;
  defaultOpen?: boolean;
  isToday?: boolean;
  pendingKeys: Set<string>;
  onToggle: (dayIndex: number, exerciseId: string, done: boolean) => void;
}

export default function PlanDayCard({ day, defaultOpen = false, isToday = false, pendingKeys, onToggle }: PlanDayCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const doneCount = day.exercises.filter((e) => e.done).length;
  const total = day.exercises.length;
  const allDone = total > 0 && doneCount === total;
  const percent = total === 0 ? 0 : Math.round((doneCount / total) * 100);

  return (
    <section
      className={`overflow-hidden rounded-2xl border bg-white transition ${
        isToday ? "border-brand-200 shadow-sm" : "border-gray-100 shadow-sm"
      }`}
      aria-label={`${WEEKDAY_LABEL[day.dayIndex] ?? ""} ${day.focus}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-3.5 py-3 text-left focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-300"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[13.5px] font-semibold text-gray-900">
              {WEEKDAY_LABEL[day.dayIndex] ?? `第 ${day.dayIndex} 天`}
            </span>
            <span className="text-gray-300">·</span>
            <span className="truncate text-[13px] text-gray-600">{day.focus}</span>
            {isToday && (
              <span className="shrink-0 rounded-full bg-brand-500 px-1.5 py-0.5 text-[9px] font-medium text-white">今天</span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-gray-400">
            约 {day.estimatedMinutes} 分钟 · 完成 {doneCount}/{total}
            {allDone && <span className="ml-1 text-green-600">已全部打卡</span>}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="h-1.5 w-12 overflow-hidden rounded-full bg-gray-100" aria-hidden>
            <div className="h-full rounded-full bg-green-500 transition-all duration-500 motion-reduce:transition-none" style={{ width: `${percent}%` }} />
          </div>
          <Icon name="chevron" className={`h-4 w-4 text-gray-300 transition-transform ${open ? "rotate-180" : ""}`} />
        </div>
      </button>

      {open && (
        <div className="divide-y divide-gray-50 border-t border-gray-50 px-3.5">
          {day.exercises.map((exercise) => (
            <PlanExerciseItem
              key={exercise.id}
              exercise={exercise}
              pending={pendingKeys.has(exercise.id)}
              onToggle={(done) => onToggle(day.dayIndex, exercise.id, done)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
