/**
 * Admin User Management Page — 后台页面 2
 * Issue #11 (李江炜)
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

/* ------------------------------------------------------------------ */
/* Domain types — mirror the `users` table                            */
/* ------------------------------------------------------------------ */
type Level = "beginner" | "intermediate" | "advanced";
type Goal = "lose_weight" | "build_muscle" | "stay_fit";

interface User {
  id: string; // UUID
  nickname: string;
  avatar_url: string;
  level: Level;
  goal: Goal;
  equipment: string[];
  weekly_days: number;
  created_at: string; // ISO
}

interface UserStats {
  total: number;
  newThisWeek: number;
  avgWeeklyDays: number;
}

interface Query {
  keyword: string;
  level: Level | "all";
  goal: Goal | "all";
  page: number;
  pageSize: number;
}

interface UserForm {
  level: Level;
  goal: Goal;
  weekly_days: number;
  equipment: string[];
}

const LEVEL_LABELS: Record<Level, string> = {
  beginner: "初级",
  intermediate: "中级",
  advanced: "高级",
};

const LEVEL_STYLES: Record<Level, string> = {
  beginner: "bg-green-100 text-green-700",
  intermediate: "bg-blue-100 text-blue-700",
  advanced: "bg-purple-100 text-purple-700",
};

const GOAL_LABELS: Record<Goal, string> = {
  lose_weight: "减脂",
  build_muscle: "增肌",
  stay_fit: "保持体能",
};

const EQUIPMENT_LABELS: Record<string, string> = {
  dumbbell: "哑铃",
  barbell: "杠铃",
  kettlebell: "壶铃",
  resistance_band: "弹力带",
  yoga_mat: "瑜伽垫",
  bench: "训练凳",
  pull_up_bar: "单杠",
  bodyweight: "徒手",
};

const EQUIPMENT_OPTIONS = Object.keys(EQUIPMENT_LABELS);

/* ------------------------------------------------------------------ */
/* Mock API                                                           */
/* ------------------------------------------------------------------ */
const MOCK_USERS: User[] = [
  {
    id: "u1",
    nickname: "张明",
    avatar_url: "",
    level: "advanced",
    goal: "build_muscle",
    equipment: ["dumbbell", "barbell", "bench"],
    weekly_days: 5,
    created_at: "2023-01-12T09:00:00Z",
  },
  {
    id: "u2",
    nickname: "李华",
    avatar_url: "",
    level: "intermediate",
    goal: "lose_weight",
    equipment: ["yoga_mat", "resistance_band"],
    weekly_days: 4,
    created_at: "2023-06-20T14:20:00Z",
  },
  {
    id: "u3",
    nickname: "王芳",
    avatar_url: "",
    level: "beginner",
    goal: "stay_fit",
    equipment: ["bodyweight"],
    weekly_days: 3,
    created_at: "2024-04-28T11:00:00Z",
  },
  {
    id: "u4",
    nickname: "赵强",
    avatar_url: "",
    level: "intermediate",
    goal: "build_muscle",
    equipment: ["kettlebell", "pull_up_bar"],
    weekly_days: 6,
    created_at: "2023-09-15T16:30:00Z",
  },
  {
    id: "u5",
    nickname: "陈静",
    avatar_url: "",
    level: "beginner",
    goal: "lose_weight",
    equipment: ["yoga_mat"],
    weekly_days: 2,
    created_at: "2024-05-01T10:15:00Z",
  },
];

async function fetchUsers(q: Query): Promise<{ items: User[]; total: number; stats: UserStats }> {
  // TODO(#11): GET /api/admin/users?keyword=&level=&goal=&page=&pageSize=
  await new Promise((r) => setTimeout(r, 400));

  const kw = q.keyword.trim().toLowerCase();
  const filtered = MOCK_USERS.filter((u) => {
    if (kw && !u.nickname.toLowerCase().includes(kw)) return false;
    if (q.level !== "all" && u.level !== q.level) return false;
    if (q.goal !== "all" && u.goal !== q.goal) return false;
    return true;
  });

  const start = (q.page - 1) * q.pageSize;
  const avg =
    MOCK_USERS.reduce((s, u) => s + u.weekly_days, 0) / Math.max(MOCK_USERS.length, 1);

  return {
    items: filtered.slice(start, start + q.pageSize),
    total: filtered.length,
    stats: {
      total: MOCK_USERS.length,
      newThisWeek: MOCK_USERS.filter(
        (u) => Date.now() - new Date(u.created_at).getTime() < 7 * 86400_000
      ).length,
      avgWeeklyDays: Math.round(avg * 10) / 10,
    },
  };
}

async function updateUser(id: string, form: UserForm): Promise<void> {
  // TODO(#11): PATCH /api/admin/users/:id  { level, goal, weekly_days, equipment }
  await new Promise((r) => setTimeout(r, 300));
  const u = MOCK_USERS.find((x) => x.id === id);
  if (!u) throw new Error("用户不存在");
  Object.assign(u, form);
}

/* ------------------------------------------------------------------ */
/* Sub-components                                                     */
/* ------------------------------------------------------------------ */
function Badge({ label, className }: { label: string; className: string }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${className}`}>
      {label}
    </span>
  );
}

function Avatar({ user }: { user: User }) {
  if (user.avatar_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={user.avatar_url} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
    );
  }
  return (
    <div className="w-7 h-7 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-xs font-semibold shrink-0" aria-hidden>
      {user.nickname.slice(0, 1)}
    </div>
  );
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {Array.from({ length: 6 }).map((_, i) => (
        <td key={i} className="px-3 py-3">
          <div className="h-3 bg-gray-200 rounded w-full" />
        </td>
      ))}
    </tr>
  );
}

function StatCard({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <div className="text-center bg-white rounded-lg p-3 shadow-sm">
      <p className={`text-xl font-bold ${color}`}>{value}</p>
      <p className="text-xs text-gray-400">{label}</p>
    </div>
  );
}

interface EditModalProps {
  user: User | null;
  onClose: () => void;
  onSubmit: (id: string, form: UserForm) => Promise<void>;
}

function EditUserModal({ user, onClose, onSubmit }: EditModalProps) {
  const [form, setForm] = useState<UserForm>({ level: "beginner", goal: "stay_fit", weekly_days: 3, equipment: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setForm({
      level: user.level,
      goal: user.goal,
      weekly_days: user.weekly_days,
      equipment: [...user.equipment],
    });
    setError(null);
  }, [user]);

  if (!user) return null;

  const toggleEquipment = (k: string) =>
    setForm((f) => ({
      ...f,
      equipment: f.equipment.includes(k) ? f.equipment.filter((x) => x !== k) : [...f.equipment, k],
    }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.weekly_days < 1 || form.weekly_days > 7) {
      setError("每周训练天数需在 1–7 之间");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit(user.id, form);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const field =
    "mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-modal-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow-xl w-full max-w-md p-4 space-y-3">
        <h2 id="user-modal-title" className="font-semibold text-gray-800">
          编辑用户 · {user.nickname}
        </h2>

        {error && (
          <p role="alert" className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">{error}</p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-gray-600">
            训练等级
            <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as Level })} className={field}>
              {(Object.keys(LEVEL_LABELS) as Level[]).map((l) => (
                <option key={l} value={l}>{LEVEL_LABELS[l]}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-gray-600">
            训练目标
            <select value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value as Goal })} className={field}>
              {(Object.keys(GOAL_LABELS) as Goal[]).map((g) => (
                <option key={g} value={g}>{GOAL_LABELS[g]}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="block text-xs text-gray-600">
          每周训练天数
          <input
            type="number"
            min={1}
            max={7}
            value={form.weekly_days}
            onChange={(e) => setForm({ ...form, weekly_days: Number(e.target.value) })}
            className={field}
          />
        </label>

        <fieldset className="text-xs text-gray-600">
          <legend className="mb-1">可用器材</legend>
          <div className="flex flex-wrap gap-2">
            {EQUIPMENT_OPTIONS.map((k) => (
              <label key={k} className="inline-flex items-center gap-1 bg-gray-50 border border-gray-200 rounded px-2 py-1 cursor-pointer">
                <input type="checkbox" checked={form.equipment.includes(k)} onChange={() => toggleEquipment(k)} />
                {EQUIPMENT_LABELS[k]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={saving} className="text-sm px-3 py-1.5 rounded border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50">取消</button>
          <button type="submit" disabled={saving} className="text-sm px-3 py-1.5 rounded bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50">
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */
export default function AdminUsersPage() {
  const [query, setQuery] = useState<Query>({
    keyword: "",
    level: "all",
    goal: "all",
    page: 1,
    pageSize: 10,
  });
  const [items, setItems] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<User | null>(null);

  const load = useCallback(async (q: Query) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchUsers(q);
      setItems(res.items);
      setTotal(res.total);
      setStats(res.stats);
    } catch (e) {
      setError(e instanceof Error ? e.message : "未知错误");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(query);
  }, [query, load]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(total / query.pageSize)),
    [total, query.pageSize]
  );

  const handleUpdate = async (id: string, form: UserForm) => {
    await updateUser(id, form);
    await load(query);
  };

  return (
    <div className="admin-container">
      <header className="admin-header">
        <a href="/" className="text-white" aria-label="返回首页">&larr;</a>
        <h1 className="font-semibold">User Management</h1>
        <span className="ml-auto text-xs text-gray-300" aria-live="polite">
          {loading ? "加载中…" : `${total} 位用户`}
        </span>
      </header>

      <div className="grid grid-cols-3 gap-3 p-4 bg-gray-50">
        {loading || !stats ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="bg-white rounded-lg p-3 shadow-sm h-[62px] animate-pulse" aria-hidden />
          ))
        ) : (
          <>
            <StatCard label="Total Users" value={stats.total} color="text-blue-500" />
            <StatCard label="New This Week" value={stats.newThisWeek} color="text-brand-500" />
            <StatCard label="Avg Weekly Days" value={stats.avgWeeklyDays} color="text-green-500" />
          </>
        )}
      </div>

      <div className="p-4 space-y-4">
        <div className="bg-white rounded-lg p-3 shadow-sm flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="kw">搜索用户</label>
          <input
            id="kw"
            value={query.keyword}
            onChange={(e) => setQuery({ ...query, keyword: e.target.value, page: 1 })}
            placeholder="搜索昵称…"
            className="flex-1 min-w-[160px] border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
          />
          <label className="sr-only" htmlFor="level">等级</label>
          <select
            id="level"
            value={query.level}
            onChange={(e) => setQuery({ ...query, level: e.target.value as Query["level"], page: 1 })}
            className="border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
          >
            <option value="all">全部等级</option>
            {(Object.keys(LEVEL_LABELS) as Level[]).map((l) => (
              <option key={l} value={l}>{LEVEL_LABELS[l]}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="goal">目标</label>
          <select
            id="goal"
            value={query.goal}
            onChange={(e) => setQuery({ ...query, goal: e.target.value as Query["goal"], page: 1 })}
            className="border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
          >
            <option value="all">全部目标</option>
            {(Object.keys(GOAL_LABELS) as Goal[]).map((g) => (
              <option key={g} value={g}>{GOAL_LABELS[g]}</option>
            ))}
          </select>
          <button type="button" onClick={() => load(query)} disabled={loading} className="text-sm px-3 py-1.5 rounded border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50">
            {loading ? "加载中…" : "刷新"}
          </button>
        </div>

        {error && (
          <div role="alert" className="bg-red-50 text-red-700 border border-red-200 rounded px-3 py-2 text-sm flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => load(query)} className="underline">重试</button>
          </div>
        )}

        <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead className="bg-gray-50 text-gray-500 text-xs">
              <tr>
                <th className="text-left px-3 py-2 font-medium">用户</th>
                <th className="text-left px-3 py-2 font-medium">等级</th>
                <th className="text-left px-3 py-2 font-medium">目标</th>
                <th className="text-left px-3 py-2 font-medium">每周天数</th>
                <th className="text-left px-3 py-2 font-medium">器材</th>
                <th className="text-left px-3 py-2 font-medium">注册时间</th>
                <th className="text-right px-3 py-2 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center text-gray-400 py-12">暂无匹配用户</td>
                </tr>
              ) : (
                items.map((u) => (
                  <tr key={u.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <Avatar user={u} />
                        <div className="min-w-0">
                          <p className="text-gray-800 truncate">{u.nickname}</p>
                          <p className="text-[11px] text-gray-400 truncate">ID: {u.id}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <Badge label={LEVEL_LABELS[u.level]} className={LEVEL_STYLES[u.level]} />
                    </td>
                    <td className="px-3 py-2 text-gray-600">{GOAL_LABELS[u.goal]}</td>
                    <td className="px-3 py-2 text-gray-600">{u.weekly_days} 天</td>
                    <td className="px-3 py-2 text-gray-500">
                      {u.equipment.map((k) => EQUIPMENT_LABELS[k] ?? k).join("、") || "徒手"}
                    </td>
                    <td className="px-3 py-2 text-gray-500">
                      {new Date(u.created_at).toLocaleDateString("zh-CN")}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button type="button" onClick={() => setEditing(u)} className="text-xs text-brand-600 hover:underline">编辑</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-xs text-gray-500">
          <span>共 {total} 条，第 {query.page}/{totalPages} 页</span>
          <div className="flex gap-2">
            <button type="button" disabled={query.page <= 1 || loading} onClick={() => setQuery({ ...query, page: query.page - 1 })} className="px-2 py-1 rounded border border-gray-300 disabled:opacity-40">上一页</button>
            <button type="button" disabled={query.page >= totalPages || loading} onClick={() => setQuery({ ...query, page: query.page + 1 })} className="px-2 py-1 rounded border border-gray-300 disabled:opacity-40">下一页</button>
          </div>
        </div>
      </div>

      <EditUserModal user={editing} onClose={() => setEditing(null)} onSubmit={handleUpdate} />
    </div>
  );
}
