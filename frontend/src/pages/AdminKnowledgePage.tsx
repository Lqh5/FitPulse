/**
 * Admin Knowledge Base Page — 后台页面 1
 * Issue #11 (李江炜)
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

type Module = "standard_action" | "muscle_activation" | "error_harm";
type Difficulty = "beginner" | "intermediate" | "advanced";

interface Exercise {
  id: string;
  name: string;
  module: Module;
  target_muscles: string[];
  difficulty: Difficulty;
  equipment_needed: string[];
  description: string;
  form_cues: string;
  breathing: string;
  common_errors: string;
  image_urls: string[];
  video_url: string;
  tags: string[];
}
interface Form {
  name: string;
  module: Module;
  target_muscles: string;
  difficulty: Difficulty;
  equipment_needed: string[];
  description: string;
  form_cues: string;
  breathing: string;
  common_errors: string;
  video_url: string;
  tags: string;
}
interface Query {
  keyword: string;
  module: Module | "all";
  difficulty: Difficulty | "all";
  page: number;
  pageSize: number;
}

const MODULE_LABELS: Record<Module, string> = { standard_action: "标准动作", muscle_activation: "肌肉激活", error_harm: "错误危害" };
const MODULE_STYLES: Record<Module, string> = {
  standard_action: "bg-blue-100 text-blue-700",
  muscle_activation: "bg-green-100 text-green-700",
  error_harm: "bg-red-100 text-red-700",
};
const DIFF_LABELS: Record<Difficulty, string> = { beginner: "初级", intermediate: "中级", advanced: "高级" };
const EQUIP: Record<string, string> = {
  dumbbell: "哑铃", barbell: "杠铃", kettlebell: "壶铃", resistance_band: "弹力带",
  yoga_mat: "瑜伽垫", bench: "训练凳", pull_up_bar: "单杠", bodyweight: "徒手",
};
const EQUIP_KEYS = Object.keys(EQUIP);

const EMPTY: Form = {
  name: "", module: "standard_action", target_muscles: "", difficulty: "beginner",
  equipment_needed: [], description: "", form_cues: "", breathing: "",
  common_errors: "", video_url: "", tags: "",
};

const MOCK: Exercise[] = [
  { id: "ex1", name: "哑铃卧推", module: "standard_action", target_muscles: ["胸大肌", "肱三头肌"], difficulty: "intermediate", equipment_needed: ["dumbbell", "bench"], description: "", form_cues: "肩胛骨后缩下沉", breathing: "下放吸气，推起呼气", common_errors: "肘部外展", image_urls: [], video_url: "", tags: ["胸", "推"] },
  { id: "ex2", name: "臀桥激活", module: "muscle_activation", target_muscles: ["臀大肌", "腘绳肌"], difficulty: "beginner", equipment_needed: ["yoga_mat"], description: "", form_cues: "脚跟发力", breathing: "抬起呼气", common_errors: "腰部代偿", image_urls: [], video_url: "", tags: ["臀", "热身"] },
  { id: "ex3", name: "深蹲膝盖内扣", module: "error_harm", target_muscles: ["股四头肌"], difficulty: "beginner", equipment_needed: ["bodyweight"], description: "", form_cues: "膝盖对脚尖", breathing: "均匀呼吸", common_errors: "臀中肌无力", image_urls: [], video_url: "", tags: ["膝", "错误"] },
  { id: "ex4", name: "弹力带划船", module: "standard_action", target_muscles: ["背阔肌"], difficulty: "beginner", equipment_needed: ["resistance_band"], description: "", form_cues: "先启动肩胛骨", breathing: "拉回呼气", common_errors: "借力摆动", image_urls: [], video_url: "", tags: ["背", "拉"] },
];

async function fetchList(q: Query): Promise<{ items: Exercise[]; total: number }> {
  // TODO(#11): GET /api/admin/exercises?keyword=&module=&difficulty=&page=&pageSize=
  await new Promise((r) => setTimeout(r, 350));
  const kw = q.keyword.trim().toLowerCase();
  const filtered = MOCK.filter((e) => {
    if (kw && !e.name.toLowerCase().includes(kw) && !e.target_muscles.some((m) => m.includes(kw)) && !e.tags.some((t) => t.includes(kw))) return false;
    if (q.module !== "all" && e.module !== q.module) return false;
    if (q.difficulty !== "all" && e.difficulty !== q.difficulty) return false;
    return true;
  });
  const start = (q.page - 1) * q.pageSize;
  return { items: filtered.slice(start, start + q.pageSize), total: filtered.length };
}
async function saveExercise(id: string | null, f: Form): Promise<Exercise> {
  // TODO(#11): POST /api/admin/exercises | PUT /api/admin/exercises/:id
  await new Promise((r) => setTimeout(r, 350));
  const split = (s: string) => s.split(/[,，]/).map((x) => x.trim()).filter(Boolean);
  return {
    id: id ?? `ex${Date.now()}`, name: f.name.trim(), module: f.module,
    target_muscles: split(f.target_muscles), difficulty: f.difficulty,
    equipment_needed: f.equipment_needed, description: f.description,
    form_cues: f.form_cues, breathing: f.breathing, common_errors: f.common_errors,
    image_urls: [], video_url: f.video_url, tags: split(f.tags),
  };
}
async function removeExercise(_id: string): Promise<void> {
  // TODO(#11): DELETE /api/admin/exercises/:id
  await new Promise((r) => setTimeout(r, 250));
}

function Badge({ label, className }: { label: string; className: string }) {
  return <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${className}`}>{label}</span>;
}

function EntryModal({ open, initial, onClose, onSubmit }: {
  open: boolean; initial: Exercise | null; onClose: () => void; onSubmit: (f: Form) => Promise<void>;
}) {
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(initial ? {
      name: initial.name, module: initial.module, target_muscles: initial.target_muscles.join("，"),
      difficulty: initial.difficulty, equipment_needed: [...initial.equipment_needed],
      description: initial.description, form_cues: initial.form_cues, breathing: initial.breathing,
      common_errors: initial.common_errors, video_url: initial.video_url, tags: initial.tags.join("，"),
    } : EMPTY);
    setErr(null);
  }, [open, initial]);

  if (!open) return null;

  const toggle = (k: string) => setForm((f) => ({
    ...f,
    equipment_needed: f.equipment_needed.includes(k) ? f.equipment_needed.filter((x) => x !== k) : [...f.equipment_needed, k],
  }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { setErr("动作名称不能为空"); return; }
    setSaving(true); setErr(null);
    try { await onSubmit(form); onClose(); }
    catch (x) { setErr(x instanceof Error ? x.message : "保存失败"); }
    finally { setSaving(false); }
  };

  const field = "mt-1 w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500";

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
      role="dialog" aria-modal="true" aria-labelledby="ex-modal"
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} className="bg-white w-full rounded-t-2xl p-3 space-y-2.5 max-h-[90vh] overflow-y-auto"
        style={{ maxWidth: "390px" }}>
        <div className="flex items-center justify-between">
          <h2 id="ex-modal" className="font-semibold text-gray-800 text-sm">{initial ? "编辑动作" : "新建动作"}</h2>
          <button type="button" onClick={onClose} className="text-gray-400 text-lg leading-none px-1" aria-label="关闭">×</button>
        </div>

        {err && <p role="alert" className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">{err}</p>}

        <label className="block text-[11px] text-gray-600">
          动作名称
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} autoFocus />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[11px] text-gray-600">
            模块
            <select value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value as Module })} className={field}>
              {(Object.keys(MODULE_LABELS) as Module[]).map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
            </select>
          </label>
          <label className="block text-[11px] text-gray-600">
            难度
            <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as Difficulty })} className={field}>
              {(Object.keys(DIFF_LABELS) as Difficulty[]).map((d) => <option key={d} value={d}>{DIFF_LABELS[d]}</option>)}
            </select>
          </label>
        </div>

        <label className="block text-[11px] text-gray-600">
          目标肌群（逗号分隔）
          <input value={form.target_muscles} onChange={(e) => setForm({ ...form, target_muscles: e.target.value })} className={field} placeholder="胸大肌，肱三头肌" />
        </label>

        <fieldset className="text-[11px] text-gray-600">
          <legend className="mb-1">所需器材</legend>
          <div className="flex flex-wrap gap-1.5">
            {EQUIP_KEYS.map((k) => (
              <label key={k} className={`inline-flex items-center gap-1 rounded px-2 py-1 border cursor-pointer ${form.equipment_needed.includes(k) ? "bg-brand-50 border-brand-300 text-brand-700" : "bg-gray-50 border-gray-200"}`}>
                <input type="checkbox" checked={form.equipment_needed.includes(k)} onChange={() => toggle(k)} className="accent-brand-500" />
                {EQUIP[k]}
              </label>
            ))}
          </div>
        </fieldset>

        {([
          ["description", "动作描述"],
          ["form_cues", "动作要点"],
          ["common_errors", "常见错误"],
        ] as const).map(([key, label]) => (
          <label key={key} className="block text-[11px] text-gray-600">
            {label}
            <textarea value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} rows={2} className={field} />
          </label>
        ))}

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[11px] text-gray-600">
            呼吸节奏
            <input value={form.breathing} onChange={(e) => setForm({ ...form, breathing: e.target.value })} className={field} />
          </label>
          <label className="block text-[11px] text-gray-600">
            标签
            <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} className={field} placeholder="胸，推" />
          </label>
        </div>

        <label className="block text-[11px] text-gray-600">
          视频 URL
          <input value={form.video_url} onChange={(e) => setForm({ ...form, video_url: e.target.value })} className={field} placeholder="https://…" />
        </label>

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={saving} className="flex-1 text-sm py-2 rounded border border-gray-300 text-gray-600 disabled:opacity-50">取消</button>
          <button type="submit" disabled={saving} className="flex-1 text-sm py-2 rounded bg-brand-500 text-white disabled:opacity-50">
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function AdminExercisesPage() {
  const [q, setQ] = useState<Query>({ keyword: "", module: "all", difficulty: "all", page: 1, pageSize: 10 });
  const [items, setItems] = useState<Exercise[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Exercise | null>(null);

  const load = useCallback(async (query: Query) => {
    setLoading(true); setErr(null);
    try { const r = await fetchList(query); setItems(r.items); setTotal(r.total); }
    catch (x) { setErr(x instanceof Error ? x.message : "未知错误"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(q); }, [q, load]);

  const pages = useMemo(() => Math.max(1, Math.ceil(total / q.pageSize)), [total, q.pageSize]);

  const submit = async (f: Form) => { await saveExercise(editing?.id ?? null, f); await load(q); };
  const del = async (ex: Exercise) => {
    if (!window.confirm(`删除「${ex.name}」？`)) return;
    try {
      await removeExercise(ex.id);
      setQ((prev) => ({ ...prev, page: items.length === 1 && prev.page > 1 ? prev.page - 1 : prev.page }));
    } catch (x) { setErr(x instanceof Error ? x.message : "删除失败"); }
  };

  return (
      <div className="admin-container">
        <header className="admin-header">
        <a href="/" className="text-white text-lg leading-none" aria-label="返回首页">&larr;</a>
        <h1 className="font-semibold text-sm">Exercise Library</h1>
        <button type="button" onClick={() => { setEditing(null); setModal(true); }}
          className="ml-auto bg-brand-500 text-white rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-brand-300">
          + 新增
        </button>
      </header>

      <div className="p-3 space-y-3">
        {/* 工具栏：搜索独占一行，两个筛选并排 */}
        <div className="bg-white rounded-lg p-2.5 shadow-sm space-y-2">
          <input
            value={q.keyword}
            onChange={(e) => setQ({ ...q, keyword: e.target.value, page: 1 })}
            placeholder="搜索名称 / 肌群 / 标签…"
            aria-label="搜索动作"
            className="w-full border border-gray-300 rounded px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <div className="grid grid-cols-2 gap-2">
            <select value={q.module} onChange={(e) => setQ({ ...q, module: e.target.value as Query["module"], page: 1 })}
              aria-label="模块"
              className="border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500">
              <option value="all">全部模块</option>
              {(Object.keys(MODULE_LABELS) as Module[]).map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
            </select>
            <select value={q.difficulty} onChange={(e) => setQ({ ...q, difficulty: e.target.value as Query["difficulty"], page: 1 })}
              aria-label="难度"
              className="border border-gray-300 rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500">
              <option value="all">全部难度</option>
              {(Object.keys(DIFF_LABELS) as Difficulty[]).map((d) => <option key={d} value={d}>{DIFF_LABELS[d]}</option>)}
            </select>
          </div>
        </div>

        {err && (
          <div role="alert" className="bg-red-50 text-red-700 border border-red-200 rounded px-2.5 py-2 text-xs flex justify-between">
            <span>{err}</span>
            <button type="button" onClick={() => load(q)} className="underline">重试</button>
          </div>
        )}

        {/* 卡片列表（替代宽表格） */}
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-white rounded-lg shadow-sm h-24 animate-pulse" aria-hidden />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="text-center text-gray-400 text-xs py-10">暂无匹配动作</p>
        ) : (
          <ul className="space-y-2">
            {items.map((e) => (
              <li key={e.id} className="bg-white rounded-lg p-3 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => { setEditing(e); setModal(true); }}
                    className="text-left text-sm font-medium text-gray-800 hover:text-brand-600">
                    {e.name}
                  </button>
                  <Badge label={MODULE_LABELS[e.module]} className={MODULE_STYLES[e.module]} />
                </div>
                <p className="text-[11px] text-gray-500 mt-1">
                  {e.target_muscles.join("、") || "—"} · {DIFF_LABELS[e.difficulty]}
                </p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  器材：{e.equipment_needed.map((k) => EQUIP[k] ?? k).join("、") || "徒手"}
                </p>
                {e.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {e.tags.map((t) => (
                      <span key={t} className="text-[10px] bg-gray-100 text-gray-500 rounded px-1.5 py-0.5">{t}</span>
                    ))}
                  </div>
                )}
                <div className="flex gap-3 mt-2 pt-2 border-t border-gray-100">
                  <button type="button" onClick={() => { setEditing(e); setModal(true); }} className="text-[11px] text-brand-600">编辑</button>
                  <button type="button" onClick={() => del(e)} className="text-[11px] text-red-600">删除</button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between text-[11px] text-gray-500">
          <span>共 {total} 条 · {q.page}/{pages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={q.page <= 1 || loading} onClick={() => setQ({ ...q, page: q.page - 1 })}
              className="px-2.5 py-1.5 rounded border border-gray-300 disabled:opacity-40">上一页</button>
            <button type="button" disabled={q.page >= pages || loading} onClick={() => setQ({ ...q, page: q.page + 1 })}
              className="px-2.5 py-1.5 rounded border border-gray-300 disabled:opacity-40">下一页</button>
          </div>
        </div>
      </div>

      <EntryModal open={modal} initial={editing} onClose={() => setModal(false)} onSubmit={submit} />
    </div>
  );
}
