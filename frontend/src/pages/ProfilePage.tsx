/**
 * 个人中心 — 用户端页面 4
 * Issue #8 / #15（张智轩）
 *
 * - 头部：头像、昵称、档案摘要
 * - 统计：本周天数 / 累计次数 / 总时长 / 累计消耗（数字滚动）
 * - 本周计划完成率环形图
 * - 编辑资料：底部抽屉表单，保存后 Toast
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { UserProfile, UserStats } from "../types";
import { dataSource } from "../services/dataSource";
import StatsPanel from "../components/profile/StatsPanel";
import ProfileForm, {
  EQUIPMENT_LABEL,
  GOAL_LABEL,
  LEVEL_LABEL,
} from "../components/profile/ProfileForm";
import ProgressRing from "../components/common/ProgressRing";
import Sheet from "../components/common/Sheet";
import ErrorBanner from "../components/common/ErrorBanner";
import Skeleton from "../components/common/Skeleton";
import Toast from "../components/common/Toast";
import Icon from "../components/common/Icon";
import { useToast } from "../hooks/useToast";

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [avatarOverride, setAvatarOverride] = useState<string | null>(null);
  const { toast, show } = useToast();
  const abortRef = useRef<AbortController | null>(null);
  const avatarUrlRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const [nextProfile, nextStats] = await Promise.all([
        dataSource.fetchProfile(controller.signal),
        dataSource.fetchUserStats(controller.signal),
      ]);
      setProfile(nextProfile);
      setStats(nextStats);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof Error ? e.message : "资料加载失败");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => abortRef.current?.abort();
  }, [load]);

  useEffect(() => () => {
    if (avatarUrlRef.current) URL.revokeObjectURL(avatarUrlRef.current);
  }, []);

  const saveProfile = async (patch: Partial<UserProfile>) => {
    const next = await dataSource.updateProfile(patch);
    setProfile(next);
    setEditing(false);
    show("资料已保存");
  };

  const pickAvatar = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      show("请选择图片文件", "error");
      return;
    }
    if (avatarUrlRef.current) URL.revokeObjectURL(avatarUrlRef.current);
    const url = URL.createObjectURL(file);
    avatarUrlRef.current = url;
    setAvatarOverride(url);
    show("头像已更新（本地预览）");
  };

  const avatar = avatarOverride ?? profile?.avatarUrl;

  return (
    <div className="page-container pb-24">
      {loading ? (
        <div className="space-y-3 p-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-20" />
          <Skeleton className="h-28" />
        </div>
      ) : !profile || !stats ? (
        <div className="p-4 pt-6">
          <ErrorBanner message={error ?? "资料加载失败"} onRetry={load} />
        </div>
      ) : (
        <>
          <header className="bg-gradient-to-br from-brand-500 to-brand-400 px-4 pb-6 pt-6 text-white">
            <div className="flex flex-col items-center text-center">
              <label className="relative cursor-pointer">
                <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-white/40 bg-white/20 text-3xl">
                  {avatar ? (
                    <img src={avatar} alt="头像" className="h-full w-full object-cover" />
                  ) : (
                    <span aria-hidden>{profile.nickname.slice(0, 1)}</span>
                  )}
                </span>
                <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-brand-500 bg-white text-brand-500">
                  <Icon name="camera" className="h-3 w-3" />
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  aria-label="更换头像"
                  onChange={(e) => {
                    pickAvatar(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>

              <h1 className="mt-3 text-lg font-semibold">{profile.nickname}</h1>
              <p className="mt-1 text-[11px] text-white/80">
                {LEVEL_LABEL[profile.level]} · {GOAL_LABEL[profile.goal]}
                {profile.equipment.length > 0 && ` · ${profile.equipment.map((k) => EQUIPMENT_LABEL[k]).slice(0, 3).join("/")}`}
              </p>

              <button
                type="button"
                onClick={() => setEditing(true)}
                className="mt-4 flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-1.5 text-[11px] font-medium transition hover:bg-white/30"
              >
                <Icon name="edit" className="h-3.5 w-3.5" />
                编辑资料
              </button>
            </div>
          </header>

          <div className="-mt-4 px-4">
            <StatsPanel stats={stats} />
          </div>

          <div className="mt-3 px-4">
            <section className="flex items-center gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <ProgressRing value={stats.weeklyCompletion} size={88} caption="本周" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-gray-800">本周计划完成率</p>
                <p className="mt-1 text-[11px] leading-relaxed text-gray-500">
                  {stats.weeklyCompletion >= 100
                    ? "全部完成，给自己加个鸡腿 🍗"
                    : `还差 ${100 - stats.weeklyCompletion}%，去计划页把今天练完吧`}
                </p>
                <Link to="/plan" className="mt-2 inline-block text-[11px] font-medium text-brand-600 hover:underline">
                  去看训练计划 →
                </Link>
              </div>
            </section>
          </div>

          <div className="mt-3 px-4">
            <ul className="divide-y divide-gray-50 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
              <li>
                <Link to="/correction" className="flex items-center gap-3 px-3.5 py-3.5 hover:bg-gray-50">
                  <span className="text-lg" aria-hidden>📷</span>
                  <span className="text-[13px] text-gray-700">我的纠错记录</span>
                  <Icon name="chevron" className="ml-auto h-4 w-4 -rotate-90 text-gray-300" />
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => show("设置页还在开发中，先用「编辑资料」改档案", "info")}
                  className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left hover:bg-gray-50"
                >
                  <span className="text-lg" aria-hidden>⚙️</span>
                  <span className="text-[13px] text-gray-700">设置</span>
                  <Icon name="chevron" className="ml-auto h-4 w-4 -rotate-90 text-gray-300" />
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setAboutOpen(true)}
                  className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left hover:bg-gray-50"
                >
                  <span className="text-lg" aria-hidden>ℹ️</span>
                  <span className="text-[13px] text-gray-700">关于 FitPulse</span>
                  <Icon name="chevron" className="ml-auto h-4 w-4 -rotate-90 text-gray-300" />
                </button>
              </li>
            </ul>
          </div>
        </>
      )}

      {profile && editing && (
        <Sheet open={editing} onClose={() => setEditing(false)} title="编辑资料">
          <ProfileForm profile={profile} onSubmit={saveProfile} />
        </Sheet>
      )}

      <Sheet open={aboutOpen} onClose={() => setAboutOpen(false)} title="关于 FitPulse">
        <div className="space-y-3 pb-4 text-[12px] leading-relaxed text-gray-600">
          <p className="text-base font-semibold text-gray-900">FitPulse 智能教练</p>
          <p>面向学生居家健身的 AI 教练：查动作、排计划、看照片纠姿势。</p>
          <div className="rounded-xl bg-gray-50 p-3 text-[11px] text-gray-500">
            <p>版本 0.1.0（课程实践）</p>
            <p className="mt-1">前端 React 18 + TypeScript + TailwindCSS</p>
            <p className="mt-0.5">后端 FastAPI + LangChain + Claude API</p>
          </div>
          <p className="text-[10px] text-gray-400">
            AI 给出的动作建议来自知识库，仅供参考，不能替代医生或专业教练的诊断。
          </p>
        </div>
      </Sheet>

      <Toast toast={toast} />
    </div>
  );
}
