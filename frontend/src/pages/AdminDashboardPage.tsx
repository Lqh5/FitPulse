/**
 * Admin Dashboard Page — 后台页面 3
 * Issue #11 (李江炜)
 */
import { useCallback, useEffect, useMemo, useState } from "react";

type ModuleKey = "standard_action" | "muscle_activation" | "error_harm";

interface Stat {
  key: string;
  label: string;
  value: number;
  delta: number;
  trend: "up" | "down" | "flat";
  color: string;
  href: string;
}
interface Point { label: string; value: number }
interface Distribution { label: string; value: number; hex: string; className: string }
interface Activity { id: string; kind: ModuleKey | "workout" | "signup"; text: string; time: string }
interface DashboardData {
  stats: Stat[];
  signups: Point[];
  workouts: Point[];
  modules: Distribution[];
  activities: Activity[];
  updatedAt: string;
}
type Range = "7d" | "30d" | "90d";

const RANGE_LABELS: Record<Range, string> = { "7d": "近7天", "30d": "近30天", "90d": "近90天" };
const MODULE_LABELS: Record<ModuleKey, string> = {
  standard_action: "标准动作",
  muscle_activation: "肌肉激活",
  error_harm: "错误危害",
};
const DOT: Record<Activity["kind"], string> = {
  workout: "bg-green-400",
  standard_action: "bg-blue-400",
  muscle_activation: "bg-purple-400",
  error_harm: "bg-red-400",
  signup: "bg-brand-400",
};

async function fetchDashboardData(range: Range): Promise<DashboardData> {
  // TODO(#11): GET /api/admin/dashboard?range=
  await new Promise((r) => setTimeout(r, 400));
  const labels = range === "7d"
    ? ["一", "二", "三", "四", "五", "六", "日"]
    : range === "30d"
    ? ["第1周", "第2周", "第3周", "第4周"]
    : ["4月", "5月", "6月"];
  const s = range === "7d" ? [12, 18, 9, 22, 16, 25, 14] : range === "30d" ? [86, 102, 94, 121] : [312, 368, 401];
  const w = range === "7d" ? [40, 52, 38, 61, 55, 70, 48] : range === "30d" ? [280, 312, 296, 341] : [1024, 1180, 1266];
  return {
    stats: [
      { key: "users", label: "用户总数", value: 1284, delta: 5.2, trend: "up", color: "text-blue-500", href: "/admin/users" },
      { key: "workouts", label: "训练记录", value: w.reduce((a, b) => a + b, 0), delta: 8.1, trend: "up", color: "text-green-500", href: "/admin/workouts" },
      { key: "corrections", label: "姿势纠正", value: 213, delta: -1.4, trend: "down", color: "text-brand-500", href: "/admin/corrections" },
      { key: "exercises", label: "标准动作", value: 156, delta: 2.0, trend: "up", color: "text-purple-500", href: "/admin/exercises" },
    ],
    signups: labels.map((l, i) => ({ label: l, value: s[i] ?? 0 })),
    workouts: labels.map((l, i) => ({ label: l, value: w[i] ?? 0 })),
    modules: [
      { label: MODULE_LABELS.standard_action, value: 68, hex: "#3b82f6", className: "bg-blue-500" },
      { label: MODULE_LABELS.muscle_activation, value: 52, hex: "#22c55e", className: "bg-green-500" },
      { label: MODULE_LABELS.error_harm, value: 36, hex: "#ef4444", className: "bg-red-500" },
    ],
    activities: [
      { id: "a1", kind: "workout", text: "张明 完成「胸+三头」训练 45 分钟", time: "2 分钟前" },
      { id: "a2", kind: "error_harm", text: "李华 提交姿势纠正，2 处中等问题", time: "15 分钟前" },
      { id: "a3", kind: "signup", text: "新用户 陈静 注册（stay_fit）", time: "3 小时前" },
    ],
    updatedAt: new Date().toLocaleString("zh-CN"),
  };
}

function StatCard({ stat, loading }: { stat: Stat; loading: boolean }) {
  const icon = stat.trend === "up" ? "▲" : stat.trend === "down" ? "▼" : "—";
  const tint = stat.trend === "up" ? "text-green-600" : stat.trend === "down" ? "text-red-600" : "text-gray-400";
  return (
    <a
      href={stat.href}
      className="block bg-white rounded-lg p-3 shadow-sm active:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-brand-500"
      aria-label={`${stat.label}：${stat.value}，较上期${stat.delta}%`}
    >
      {loading ? (
        <div className="animate-pulse space-y-2">
          <div className="h-5 w-12 bg-gray-200 rounded" />
          <div className="h-3 w-16 bg-gray-100 rounded" />
        </div>
      ) : (
        <>
          <p className={`text-lg font-bold leading-tight ${stat.color}`}>{stat.value}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">{stat.label}</p>
          <p className={`text-[10px] mt-0.5 ${tint}`}>{icon} {Math.abs(stat.delta)}%</p>
        </>
      )}
    </a>
  );
}

function BarChart({ title, data, color = "bg-brand-500" }: { title: string; data: Point[]; color?: string }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <section className="bg-white rounded-lg p-3 shadow-sm" aria-label={title}>
      <h2 className="text-xs font-semibold text-gray-700 mb-2">{title}</h2>
      <div className="flex items-end gap-1 h-28" role="img" aria-label={`${title} 柱状图`}>
        {data.map((d) => (
          <div key={d.label} className="flex-1 flex flex-col items-center gap-1 min-w-0">
            <div className="w-full flex items-end h-full">
              <div
                className={`w-full ${color} rounded-t transition-all duration-500`}
                style={{ height: `${(d.value / max) * 100}%` }}
                title={`${d.label}: ${d.value}`}
              />
            </div>
            <span className="text-[9px] text-gray-400 truncate w-full text-center">{d.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function LineChart({ title, data, color = "#22c55e" }: { title: string; data: Point[]; color?: string }) {
  const W = 300, H = 96, P = 8;
  const max = Math.max(...data.map((d) => d.value), 1);
  const min = Math.min(...data.map((d) => d.value), 0);
  const span = max - min || 1;
  const pts = data.map((d, i) => {
    const x = P + (i / Math.max(data.length - 1, 1)) * (W - P * 2);
    const y = H - P - ((d.value - min) / span) * (H - P * 2);
    return { x, y, ...d };
  });
  const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const area = `${path} L${pts[pts.length - 1]?.x ?? 0},${H - P} L${pts[0]?.x ?? 0},${H - P} Z`;
  return (
    <section className="bg-white rounded-lg p-3 shadow-sm" aria-label={title}>
      <h2 className="text-xs font-semibold text-gray-700 mb-2">{title}</h2>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-24" role="img" aria-label={`${title} 折线图`}>
        <path d={area} fill={color} fillOpacity={0.15} />
        <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p) => (
          <circle key={p.label} cx={p.x} cy={p.y} r={2.5} fill={color}>
            <title>{`${p.label}: ${p.value}`}</title>
          </circle>
        ))}
      </svg>
    </section>
  );
}

function DonutChart({ title, data }: { title: string; data: Distribution[] }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  let acc = 0;
  const stops = data.map((d) => {
    const start = (acc / total) * 100;
    acc += d.value;
    return `${d.hex} ${start}% ${(acc / total) * 100}%`;
  }).join(", ");
  return (
    <section className="bg-white rounded-lg p-3 shadow-sm" aria-label={title}>
      <h2 className="text-xs font-semibold text-gray-700 mb-2">{title}</h2>
      <div className="flex items-center gap-3">
        <div className="w-20 h-20 rounded-full shrink-0" style={{ background: `conic-gradient(${stops})` }}
          role="img" aria-label={`${title} 环形图`}>
          <div className="w-full h-full rounded-full bg-white flex items-center justify-center">
            <span className="text-xs font-bold text-gray-700">{total}</span>
          </div>
        </div>
        <ul className="space-y-1 text-[11px] flex-1 min-w-0">
          {data.map((d) => (
            <li key={d.label} className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-sm shrink-0 ${d.className}`} />
              <span className="text-gray-600 truncate">{d.label}</span>
              <span className="text-gray-400 ml-auto">{d.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ActivityFeed({ items }: { items: Activity[] }) {
  return (
    <section className="bg-white rounded-lg p-3 shadow-sm" aria-label="最近动态">
      <h2 className="text-xs font-semibold text-gray-700 mb-2">最近动态</h2>
      <ul className="space-y-2.5">
        {items.map((it) => (
          <li key={it.id} className="flex items-start gap-2 text-[11px]">
            <span className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${DOT[it.kind]}`} />
            <div className="min-w-0">
              <p className="text-gray-700 leading-snug">{it.text}</p>
              <p className="text-gray-400">{it.time}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AdminDashboardPage() {
  const [range, setRange] = useState<Range>("30d");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (r: Range) => {
    setLoading(true);
    setError(null);
    try { setData(await fetchDashboardData(r)); }
    catch (e) { setError(e instanceof Error ? e.message : "未知错误"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(range); }, [range, load]);

  const totals = useMemo(() => ({
    reg: data?.signups.reduce((s, p) => s + p.value, 0) ?? 0,
    workout: data?.workouts.reduce((s, p) => s + p.value, 0) ?? 0,
  }), [data]);

  return (
       <div className="admin-container">
        <header className="admin-header">
        <a href="/" className="text-white text-lg leading-none" aria-label="返回首页">&larr;</a>
        <h1 className="font-semibold text-sm">System Dashboard</h1>
        <div className="ml-auto flex items-center gap-1">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value as Range)}
            disabled={loading}
            aria-label="时间范围"
            className="text-[11px] text-white bg-gray-800 rounded px-1.5 py-1 border border-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            {(Object.keys(RANGE_LABELS) as Range[]).map((r) => (
              <option key={r} value={r}>{RANGE_LABELS[r]}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => load(range)}
            disabled={loading}
            className="text-[11px] bg-gray-800 hover:bg-gray-700 rounded px-2 py-1 border border-gray-700 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            {loading ? "…" : "刷新"}
          </button>
        </div>
      </header>

      <div className="p-3 space-y-3">
        {error && (
          <div role="alert" className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-2.5 py-2 text-xs flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => load(range)} className="underline">重试</button>
          </div>
        )}

        {/* 2×2 统计卡 */}
        <div className="grid grid-cols-2 gap-2">
          {data
            ? data.stats.map((s) => <StatCard key={s.key} stat={s} loading={loading} />)
            : Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="bg-white rounded-lg p-3 shadow-sm animate-pulse h-[76px]" aria-hidden />
              ))}
        </div>

        {data && !loading ? (
          <>
            <BarChart title={`新增用户（${RANGE_LABELS[range]} · ${totals.reg}）`} data={data.signups} color="bg-blue-500" />
            <LineChart title={`训练完成量（${RANGE_LABELS[range]} · ${totals.workout}）`} data={data.workouts} />
            <DonutChart title="动作库模块分布" data={data.modules} />
            <ActivityFeed items={data.activities} />
            <p className="text-center text-[10px] text-gray-400 pb-2">最近更新：{data.updatedAt}</p>
          </>
        ) : (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-white rounded-lg shadow-sm animate-pulse h-36" aria-hidden />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
