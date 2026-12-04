import type { PlanExercise } from "../../types";
import Icon from "../common/Icon";

/** 知识库示意图是 1200×820 的双栏教学图，缩到 44px 看不清，列表里用图标代替 */
function emojiFor(name: string): string {
  if (/深蹲|箭步|腿|臀桥|提踵/.test(name)) return "🦵";
  if (/俯卧撑|卧推|肩推|推举/.test(name)) return "💪";
  if (/划船|弯举|下拉|拉/.test(name)) return "🏋️";
  if (/平板|核心|卷腹|死虫/.test(name)) return "🧘";
  return "🏋️";
}

interface PlanExerciseItemProps {
  exercise: PlanExercise;
  /** 正在提交打卡，显示局部 loading */
  pending?: boolean;
  onToggle: (done: boolean) => void;
}

export default function PlanExerciseItem({ exercise, pending = false, onToggle }: PlanExerciseItemProps) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50/70">
        <span className="text-lg" aria-hidden>
          {emojiFor(exercise.name)}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <p className={`truncate text-[13.5px] font-medium ${exercise.done ? "text-gray-400" : "text-gray-800"}`}>
          {exercise.name}
        </p>
        <p className="mt-0.5 text-[11px] text-gray-400">
          {exercise.sets} 组 × {exercise.reps} · 休息 {exercise.restSeconds}s
        </p>
      </div>

      <button
        type="button"
        onClick={() => onToggle(!exercise.done)}
        disabled={pending}
        aria-pressed={exercise.done}
        aria-label={`${exercise.done ? "取消完成" : "标记完成"}：${exercise.name}`}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition active:scale-95 focus:outline-none focus:ring-2 focus:ring-brand-300 motion-reduce:active:scale-100 ${
          exercise.done
            ? "border-green-500 bg-green-500 text-white"
            : "border-gray-200 bg-white text-transparent hover:border-brand-300"
        } ${pending ? "opacity-60" : ""}`}
      >
        {pending ? (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/50 border-t-white" aria-hidden />
        ) : (
          <Icon name="check" className="h-4 w-4" strokeWidth={2.6} />
        )}
      </button>
    </div>
  );
}
