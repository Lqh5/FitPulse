/**
 * 训练计划页 — 用户端页面 2
 * Issue #8 / #15（张智轩）
 *
 * - 周切换：上周 / 本周 / 下周
 * - 本周完成率环形图
 * - 日卡片：今天默认展开，其余收起；动作勾选即打卡（乐观更新，失败回滚）
 * - 重新生成：二次确认 + 按钮内 loading
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { TrainingPlan } from "../types";
import { dataSource } from "../services/dataSource";
import WeekPicker, { type WeekOffset } from "../components/plan/WeekPicker";
import PlanDayCard from "../components/plan/PlanDayCard";
import ProgressRing from "../components/common/ProgressRing";
import EmptyState from "../components/common/EmptyState";
import ErrorBanner from "../components/common/ErrorBanner";
import Skeleton from "../components/common/Skeleton";
import ConfirmDialog from "../components/common/ConfirmDialog";
import Toast from "../components/common/Toast";
import Icon from "../components/common/Icon";
import { useToast } from "../hooks/useToast";

const WEEK_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function todayIndex(): number {
  const day = new Date().getDay();
  return day === 0 ? 7 : day;
}

function formatRange(weekStart: string): string {
  const start = new Date(`${weekStart}T00:00:00`);
  if (Number.isNaN(start.getTime())) return "";
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return `${start.getMonth() + 1}月${start.getDate()}日 – ${end.getMonth() + 1}月${end.getDate()}日`;
}

export default function PlanPage() {
  const [weekOffset, setWeekOffset] = useState<WeekOffset>(0);
  const [plan, setPlan] = useState<TrainingPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const { toast, show } = useToast();
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async (offset: WeekOffset) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const next = await dataSource.fetchPlan(offset, controller.signal);
      setPlan(next);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof Error ? e.message : "计划加载失败");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(weekOffset);
    return () => abortRef.current?.abort();
  }, [weekOffset, load]);

  const totals = useMemo(() => {
    const exercises = plan?.days.flatMap((d) => d.exercises) ?? [];
    const done = exercises.filter((e) => e.done).length;
    return { total: exercises.length, done, percent: exercises.length ? Math.round((done / exercises.length) * 100) : 0 };
  }, [plan]);

  const toggle = async (dayIndex: number, exerciseId: string, done: boolean) => {
    if (!plan) return;
    const planId = plan.id;

    // 乐观更新：先改 UI，失败再回滚
    setPlan((prev) =>
      prev && {
        ...prev,
        days: prev.days.map((day) =>
          day.dayIndex === dayIndex
            ? { ...day, exercises: day.exercises.map((ex) => (ex.id === exerciseId ? { ...ex, done } : ex)) }
            : day
        ),
      }
    );
    setPendingKeys((prev) => new Set(prev).add(exerciseId));

    try {
      await dataSource.togglePlanExercise(planId, dayIndex, exerciseId, done);
    } catch {
      setPlan((prev) =>
        prev && {
          ...prev,
          days: prev.days.map((day) =>
            day.dayIndex === dayIndex
              ? { ...day, exercises: day.exercises.map((ex) => (ex.id === exerciseId ? { ...ex, done: !done } : ex)) }
              : day
          ),
        }
      );
      show("打卡失败，请重试", "error");
    } finally {
      setPendingKeys((prev) => {
        const next = new Set(prev);
        next.delete(exerciseId);
        return next;
      });
    }
  };

  const regenerate = async () => {
    setConfirmOpen(false);
    setRegenerating(true);
    try {
      const next = await dataSource.regeneratePlan(weekOffset);
      setPlan(next);
      show("已重新生成本周计划");
    } catch (e) {
      show(e instanceof Error ? e.message : "生成失败，请稍后重试", "error");
    } finally {
      setRegenerating(false);
    }
  };

  const today = todayIndex();

  return (
    <div className="page-container pb-24">
      <header className="sticky top-0 z-20 bg-gradient-to-r from-brand-500 to-brand-400 px-4 pb-3 pt-4 text-white shadow-sm">
        <div className="flex items-center gap-2">
          <div className="min-w-0">
            <h1 className="text-[17px] font-semibold leading-tight">训练计划</h1>
            <p className="mt-0.5 text-[11px] text-white/80">结合你的档案每周自动安排</p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={!plan || loading || regenerating}
            className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-medium transition hover:bg-white/25 disabled:opacity-50"
          >
            <Icon name="refresh" className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`} />
            {regenerating ? "生成中" : "重新生成"}
          </button>
        </div>
      </header>

      <div className="pt-3">
        <WeekPicker value={weekOffset} onChange={setWeekOffset} range={plan ? formatRange(plan.weekStart) : undefined} />
      </div>

      <div className="space-y-3 p-4">
        {error && <ErrorBanner message={error} onRetry={() => load(weekOffset)} />}

        {loading ? (
          <>
            <Skeleton className="h-28" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </>
        ) : !plan || plan.days.length === 0 ? (
          <EmptyState
            icon="📋"
            title={weekOffset === 1 ? "下周的计划还没排" : "还没有训练计划"}
            description="去对话页跟教练说一句「帮我排个计划」，会按你的水平、目标和器械生成。"
            action={
              <Link
                to="/"
                className="rounded-full bg-brand-500 px-5 py-2.5 text-xs font-medium text-white shadow-sm transition hover:bg-brand-600"
              >
                去生成计划
              </Link>
            }
          />
        ) : (
          <>
            <section className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm">
              <ProgressRing value={totals.percent} size={92} caption="完成率" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-900">
                  {totals.done === totals.total ? "本周全部完成 🎉" : "本周还差一点"}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-gray-500">
                  已完成 {totals.done}/{totals.total} 个动作，共 {plan.days.length} 个训练日。
                </p>
                <p className="mt-1.5 text-[11px] text-gray-400">
                  本周还剩{" "}
                  {plan.days.filter((d) => d.dayIndex >= today && d.exercises.some((e) => !e.done)).length} 天待练
                </p>
              </div>
            </section>

            {plan.days.map((day) => (
              <PlanDayCard
                key={day.dayIndex}
                day={day}
                defaultOpen={weekOffset === 0 && day.dayIndex === today}
                isToday={weekOffset === 0 && day.dayIndex === today}
                pendingKeys={pendingKeys}
                onToggle={toggle}
              />
            ))}

            <p className="pt-1 text-center text-[10px] text-gray-400">
              打卡后会自动更新完成率 · 今天是{WEEK_NAMES[new Date().getDay()]}
            </p>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="重新生成计划？"
        description="会按你当前的档案重新排一次，已有的打卡记录会被清空。"
        confirmText="重新生成"
        onConfirm={regenerate}
        onCancel={() => setConfirmOpen(false)}
      />

      <Toast toast={toast} />
    </div>
  );
}
