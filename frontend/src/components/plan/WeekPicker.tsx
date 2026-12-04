export type WeekOffset = -1 | 0 | 1;

const OPTIONS: { value: WeekOffset; label: string }[] = [
  { value: -1, label: "上周" },
  { value: 0, label: "本周" },
  { value: 1, label: "下周" },
];

interface WeekPickerProps {
  value: WeekOffset;
  onChange: (value: WeekOffset) => void;
  /** 本周周一的日期，用于显示区间 */
  range?: string;
}

export default function WeekPicker({ value, onChange, range }: WeekPickerProps) {
  return (
    <div className="px-4">
      <div className="flex rounded-full bg-gray-100 p-1" role="tablist" aria-label="选择周">
        {OPTIONS.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(option.value)}
              className={`flex-1 rounded-full py-1.5 text-xs font-medium transition ${
                active ? "bg-brand-500 text-white shadow-sm" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {range && <p className="mt-1.5 text-center text-[10px] text-gray-400">{range}</p>}
    </div>
  );
}
