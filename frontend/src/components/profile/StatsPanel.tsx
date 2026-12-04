import { useEffect, useState } from "react";
import type { UserStats } from "../../types";

/** 数字滚动，尊重 prefers-reduced-motion（设计说明 §4.4） */
function useCountUp(target: number, duration = 700): number {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}

function StatItem({ label, value, unit }: { label: string; value: number; unit?: string }) {
  const animated = useCountUp(value);
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-3.5 text-center shadow-sm">
      <p className="text-xl font-bold leading-none text-brand-500">
        {animated}
        {unit && <span className="ml-0.5 text-xs font-medium text-brand-400">{unit}</span>}
      </p>
      <p className="mt-1.5 text-[10.5px] text-gray-400">{label}</p>
    </div>
  );
}

export default function StatsPanel({ stats }: { stats: UserStats }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <StatItem label="本周训练天数" value={stats.weeklyDays} unit="天" />
      <StatItem label="累计训练次数" value={stats.totalSessions} unit="次" />
      <StatItem label="总训练时长" value={stats.totalHours} unit="h" />
      <StatItem label="累计消耗" value={stats.totalKcal} unit="kcal" />
    </div>
  );
}
