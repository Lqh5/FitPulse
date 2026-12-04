import { useState, type FormEvent } from "react";
import type { EquipmentKey, Goal, Level, UserProfile } from "../../types";

export const LEVEL_LABEL: Record<Level, string> = {
  beginner: "初级",
  intermediate: "中级",
  advanced: "高级",
};

export const GOAL_LABEL: Record<Goal, string> = {
  lose_weight: "减脂",
  build_muscle: "增肌",
  stay_fit: "保持体能",
};

/** 与知识库 equipment_needed 取值一致（设计说明 §5.3.6） */
export const EQUIPMENT_LABEL: Record<EquipmentKey, string> = {
  bodyweight: "自重",
  yoga_mat: "瑜伽垫",
  resistance_band: "弹力带",
  dumbbell: "哑铃",
  kettlebell: "壶铃",
  pull_up_bar: "单杠",
};

const EQUIPMENT_KEYS = Object.keys(EQUIPMENT_LABEL) as EquipmentKey[];

interface ProfileFormProps {
  profile: UserProfile;
  onSubmit: (patch: Partial<UserProfile>) => Promise<void>;
}

export default function ProfileForm({ profile, onSubmit }: ProfileFormProps) {
  const [nickname, setNickname] = useState(profile.nickname);
  const [level, setLevel] = useState<Level>(profile.level);
  const [goal, setGoal] = useState<Goal>(profile.goal);
  const [equipment, setEquipment] = useState<EquipmentKey[]>(profile.equipment);
  const [weeklyDays, setWeeklyDays] = useState(profile.weeklyDays);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleEquipment = (key: EquipmentKey) => {
    setEquipment((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = nickname.trim();
    if (trimmed.length < 1 || trimmed.length > 20) {
      setError("昵称需要 1–20 个字");
      return;
    }
    if (weeklyDays < 1 || weeklyDays > 7) {
      setError("每周训练天数需要在 1–7 之间");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ nickname: trimmed, level, goal, equipment, weeklyDays });
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  };

  const fieldClass =
    "mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px] focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

  return (
    <form id="profile-form" onSubmit={submit} className="space-y-4 pb-2">
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-700">
          {error}
        </p>
      )}

      <label className="block">
        <span className="text-[11px] text-gray-500">昵称</span>
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} className={fieldClass} />
      </label>

      <div>
        <span className="text-[11px] text-gray-500">训练水平</span>
        <div className="mt-1 grid grid-cols-3 gap-1.5">
          {(Object.keys(LEVEL_LABEL) as Level[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setLevel(key)}
              aria-pressed={level === key}
              className={`rounded-xl border py-2 text-xs transition ${
                level === key ? "border-brand-400 bg-brand-50 text-brand-700" : "border-gray-200 text-gray-600"
              }`}
            >
              {LEVEL_LABEL[key]}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="text-[11px] text-gray-500">训练目标</span>
        <div className="mt-1 grid grid-cols-3 gap-1.5">
          {(Object.keys(GOAL_LABEL) as Goal[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setGoal(key)}
              aria-pressed={goal === key}
              className={`rounded-xl border py-2 text-xs transition ${
                goal === key ? "border-brand-400 bg-brand-50 text-brand-700" : "border-gray-200 text-gray-600"
              }`}
            >
              {GOAL_LABEL[key]}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="text-[11px] text-gray-500">可用器械（可多选）</span>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {EQUIPMENT_KEYS.map((key) => {
            const active = equipment.includes(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleEquipment(key)}
                aria-pressed={active}
                className={`rounded-full border px-3 py-1.5 text-[11px] transition ${
                  active ? "border-brand-300 bg-brand-50 text-brand-700" : "border-gray-200 text-gray-500"
                }`}
              >
                {EQUIPMENT_LABEL[key]}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="text-[11px] text-gray-500">每周训练天数</span>
        <div className="mt-1 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setWeeklyDays((d) => Math.max(1, d - 1))}
            aria-label="减少一天"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 text-lg text-gray-500 disabled:opacity-40"
            disabled={weeklyDays <= 1}
          >
            −
          </button>
          <span className="w-10 text-center text-sm font-semibold text-gray-800" aria-live="polite">
            {weeklyDays} 天
          </span>
          <button
            type="button"
            onClick={() => setWeeklyDays((d) => Math.min(7, d + 1))}
            aria-label="增加一天"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 text-lg text-gray-500 disabled:opacity-40"
            disabled={weeklyDays >= 7}
          >
            +
          </button>
          <span className="text-[10px] text-gray-400">建议 3–5 天，恢复也很重要</span>
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="w-full rounded-full bg-brand-500 py-3 text-sm font-medium text-white shadow-sm transition hover:bg-brand-600 disabled:opacity-60"
      >
        {saving ? "保存中…" : "保存资料"}
      </button>
    </form>
  );
}
