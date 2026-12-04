import { Link } from "react-router-dom";
import type { ExerciseCard, PlanCard, CorrectionCard, RichCard } from "../../types";
import Icon from "../common/Icon";

interface CardBubbleProps {
  card: RichCard;
  /** 卡片底部「继续问」类操作，把提示语回填到输入框 */
  onAsk?: (prompt: string) => void;
}

function ExerciseCardView({ card, onAsk }: { card: ExerciseCard; onAsk?: (prompt: string) => void }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      {card.image && (
        <img
          src={card.image}
          alt={`${card.name}标准动作示意`}
          loading="lazy"
          className="h-40 w-full bg-[#F7F3EA] object-contain"
        />
      )}

      <div className="p-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-900">{card.name}</h3>
          <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-600">
            标准动作
          </span>
        </div>

        <div className="mt-2 flex flex-wrap gap-1">
          {card.muscles.map((m) => (
            <span key={m} className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600">
              {m}
            </span>
          ))}
        </div>

        <ol className="mt-3 space-y-1.5 text-[12.5px] leading-relaxed text-gray-700">
          {card.steps.map((step, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-[3px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[9px] font-semibold text-brand-600">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>

        <div className="mt-3 flex items-start gap-1.5 rounded-lg bg-sky-50 px-2.5 py-2 text-[11px] leading-relaxed text-sky-800">
          <span aria-hidden>🫁</span>
          <span>呼吸：{card.breathing}</span>
        </div>

        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">
          <span aria-hidden>⚠️</span>
          <span>常见错误：{card.commonErrors.join("、")}</span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5">
          <p className="min-w-0 truncate text-[10px] text-gray-400">📚 {card.reference}</p>
          {onAsk && (
            <button
              type="button"
              onClick={() => onAsk("臀桥的标准动作是什么？")}
              className="shrink-0 text-[11px] font-medium text-brand-600 hover:underline focus:outline-none focus:ring-2 focus:ring-brand-300 rounded"
            >
              再问一个
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function PlanCardView({ card }: { card: PlanCard }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-sm">
      <div className="bg-gradient-to-r from-brand-500 to-brand-400 px-3.5 py-3 text-white">
        <p className="text-[10px] uppercase tracking-wide text-white/70">训练计划已生成</p>
        <p className="mt-0.5 text-sm font-semibold leading-snug">{card.headline}</p>
      </div>
      <div className="p-3.5">
        <div className="flex flex-wrap gap-1.5">
          {card.focuses.map((f) => (
            <span key={f} className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] text-brand-700">
              {f}
            </span>
          ))}
        </div>
        <p className="mt-2.5 text-[11px] text-gray-500">每周 {card.weeklyDays} 练 · 动作、组次与休息都已排好</p>
        <Link
          to="/plan"
          className="mt-3 flex items-center justify-center gap-1 rounded-xl bg-brand-500 py-2.5 text-xs font-medium text-white transition hover:bg-brand-600 active:scale-[0.99] motion-reduce:active:scale-100"
        >
          查看完整计划
          <Icon name="chevron" className="h-3.5 w-3.5 -rotate-90" />
        </Link>
      </div>
    </div>
  );
}

function CorrectionCardView({ card }: { card: CorrectionCard }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div className="flex items-center gap-2.5 px-3.5 pt-3.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-lg" aria-hidden>
          📷
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900">拍照纠动作</p>
          <p className="text-[11px] text-gray-500">
            示例：{card.exerciseName} · {card.issueCount} 处问题
            {card.severeCount > 0 && `（${card.severeCount} 处严重）`}
          </p>
        </div>
      </div>
      <div className="px-3.5 pb-3.5">
        <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
          侧面或斜前方 45°，能看见全身，光线够亮即可。
        </p>
        <Link
          to="/correction"
          className="mt-3 flex items-center justify-center gap-1 rounded-xl border border-brand-200 bg-brand-50 py-2.5 text-xs font-medium text-brand-700 transition hover:bg-brand-100"
        >
          去上传照片
          <Icon name="chevron" className="h-3.5 w-3.5 -rotate-90" />
        </Link>
      </div>
    </div>
  );
}

export default function CardBubble({ card, onAsk }: CardBubbleProps) {
  if (card.kind === "exercise") return <ExerciseCardView card={card} onAsk={onAsk} />;
  if (card.kind === "plan") return <PlanCardView card={card} />;
  return <CorrectionCardView card={card} />;
}
