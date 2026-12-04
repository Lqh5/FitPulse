const PRESETS = [
  { icon: "🔍", label: "查动作", prompt: "深蹲的标准动作是什么？" },
  { icon: "📋", label: "生成计划", prompt: "帮我生成一个训练计划" },
  { icon: "📷", label: "动作纠错", prompt: "我该怎么拍照做动作纠错？" },
];

interface QuickActionsProps {
  onPick: (prompt: string) => void;
  disabled?: boolean;
}

/** 点击后填入输入框，不直接发送（设计说明 §3.4.1） */
export default function QuickActions({ onPick, disabled }: QuickActionsProps) {
  return (
    <div className="flex gap-2 overflow-x-auto px-4 py-2 no-scrollbar">
      {PRESETS.map((item) => (
        <button
          key={item.label}
          type="button"
          disabled={disabled}
          onClick={() => onPick(item.prompt)}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 transition active:scale-95 disabled:opacity-40 motion-reduce:active:scale-100"
        >
          <span aria-hidden>{item.icon}</span>
          {item.label}
        </button>
      ))}
    </div>
  );
}
