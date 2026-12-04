/**
 * Mock 数据层 — Issue #15（张智轩）
 *
 * 目的：后端接口（徐心铭 #7）就绪前，四张用户页都能真实交互。
 * 约定：每个函数都模拟网络延迟，流式接口逐事件回调，函数签名与 dataSource 的真实实现保持一致。
 * 切换：.env 里 VITE_USE_MOCK=false 即走真实接口，页面代码不用改。
 */

import type {
  CorrectionHistoryItem,
  CorrectionReport,
  PlanDay,
  TrainingPlan,
  UserProfile,
  UserStats,
} from "../types";
import type { StreamEvent } from "./sse";
import { toLocalISODate } from "../utils/date";

/* ------------------------------------------------------------------ */
/* 通用工具                                                            */
/* ------------------------------------------------------------------ */

export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const IMG = "/images/exercises";

/* ------------------------------------------------------------------ */
/* 用户档案                                                            */
/* ------------------------------------------------------------------ */

let profile: UserProfile = {
  nickname: "健身小明",
  avatarUrl: "",
  level: "beginner",
  goal: "lose_weight",
  equipment: ["bodyweight", "yoga_mat", "dumbbell"],
  weeklyDays: 4,
};

const stats: UserStats = {
  weeklyDays: 3,
  totalSessions: 28,
  totalHours: 21,
  totalKcal: 320,
  weeklyCompletion: 50,
};

export async function fetchProfile(signal?: AbortSignal): Promise<UserProfile> {
  await wait(400, signal);
  return clone(profile);
}

export async function updateProfile(
  patch: Partial<UserProfile>,
  signal?: AbortSignal
): Promise<UserProfile> {
  await wait(450, signal);
  profile = { ...profile, ...patch };
  return clone(profile);
}

export async function fetchUserStats(signal?: AbortSignal): Promise<UserStats> {
  await wait(500, signal);
  return clone(stats);
}

/* ------------------------------------------------------------------ */
/* 训练计划                                                            */
/* ------------------------------------------------------------------ */

function mondayOfWeek(offset: number): Date {
  const now = new Date();
  const day = now.getDay() === 0 ? 7 : now.getDay(); // 周日按 7 算
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (day - 1) + offset * 7);
  return monday;
}

function weekStartISO(offset: number): string {
  return toLocalISODate(mondayOfWeek(offset));
}

const WEEK_DAYS: Omit<PlanDay, "exercises">[] = [
  { dayIndex: 1, focus: "胸部 + 三头", estimatedMinutes: 45 },
  { dayIndex: 3, focus: "背部 + 二头", estimatedMinutes: 40 },
  { dayIndex: 5, focus: "腿部 + 肩部", estimatedMinutes: 50 },
  { dayIndex: 7, focus: "核心 + 激活", estimatedMinutes: 30 },
];

const BASE_EXERCISES: Record<number, PlanDay["exercises"]> = {
  1: [
    { id: "e-pushup", name: "俯卧撑", sets: 4, reps: "12 次", restSeconds: 60, done: false, image: `${IMG}/04-push-up.svg` },
    { id: "e-close-pushup", name: "窄距俯卧撑", sets: 3, reps: "10 次", restSeconds: 60, done: false },
  ],
  3: [
    { id: "e-row", name: "哑铃划船", sets: 4, reps: "10 次", restSeconds: 60, done: false, image: `${IMG}/08-dumbbell-row.svg` },
    { id: "e-curl", name: "哑铃弯举", sets: 3, reps: "12 次", restSeconds: 60, done: false },
  ],
  5: [
    { id: "e-squat", name: "自重深蹲", sets: 4, reps: "15 次", restSeconds: 90, done: false, image: `${IMG}/01-bodyweight-squat.svg` },
    { id: "e-press", name: "哑铃肩上推", sets: 3, reps: "10 次", restSeconds: 60, done: false, image: `${IMG}/10-dumbbell-shoulder-press.svg` },
  ],
  7: [
    { id: "e-plank", name: "平板支撑", sets: 3, reps: "40 秒", restSeconds: 45, done: false, image: `${IMG}/05-forearm-plank.svg` },
    { id: "e-glute", name: "臀桥", sets: 3, reps: "15 次", restSeconds: 45, done: false, image: `${IMG}/02-glute-bridge.svg` },
  ],
};

/** 每个动作的完成状态：本周是按周几递增的进度，上周全完成，下周为空 */
const DONE_THIS_WEEK = new Set(["e-pushup", "e-close-pushup", "e-row", "e-curl"]);

function buildPlan(offset: -1 | 0 | 1): TrainingPlan {
  const days: PlanDay[] =
    offset === 1
      ? []
      : WEEK_DAYS.map((day) => ({
          ...day,
          exercises: BASE_EXERCISES[day.dayIndex].map((ex) => ({
            ...ex,
            done: offset === -1 ? true : DONE_THIS_WEEK.has(ex.id),
          })),
        }));

  return {
    id: `plan-${offset === 0 ? "current" : offset === -1 ? "last" : "next"}`,
    weekStart: weekStartISO(offset),
    weekOffset: offset,
    days,
  };
}

const plans: Record<-1 | 0 | 1, TrainingPlan> = {
  "-1": buildPlan(-1),
  0: buildPlan(0),
  1: buildPlan(1),
};

export async function fetchPlan(weekOffset: -1 | 0 | 1, signal?: AbortSignal): Promise<TrainingPlan> {
  await wait(500, signal);
  return clone(plans[weekOffset]);
}

export async function togglePlanExercise(
  planId: string,
  dayIndex: number,
  exerciseId: string,
  done: boolean,
  signal?: AbortSignal
): Promise<void> {
  await wait(260, signal);
  const plan = Object.values(plans).find((p) => p.id === planId);
  const exercise = plan?.days
    .find((d) => d.dayIndex === dayIndex)
    ?.exercises.find((e) => e.id === exerciseId);
  if (!exercise) throw new Error("没找到这条训练动作，请刷新后重试");
  exercise.done = done;
}

export async function regeneratePlan(
  weekOffset: -1 | 0 | 1,
  signal?: AbortSignal
): Promise<TrainingPlan> {
  await wait(1200, signal);
  const fresh = buildPlan(weekOffset);
  fresh.days.forEach((day) => day.exercises.forEach((ex) => (ex.done = false)));
  fresh.id = `plan-${weekOffset}-${Date.now()}`;
  // 注册回计划表，否则生成后打卡会找不到这个 planId
  plans[weekOffset] = clone(fresh);
  return clone(fresh);
}

/* ------------------------------------------------------------------ */
/* 知识卡片（对话里用）                                                  */
/* ------------------------------------------------------------------ */

const EXERCISE_LIB: Record<string, Omit<Extract<import("../types").RichCard, { kind: "exercise" }>, "kind">> = {
  深蹲: {
    name: "自重深蹲",
    muscles: ["股四头肌", "臀大肌", "核心"],
    steps: [
      "双脚与肩同宽，脚尖自然外展 5°–15°，三点压地",
      "髋部向后坐，膝盖沿脚尖方向屈伸",
      "全脚掌踩稳后，脚掌推地起身",
      "肋骨下沉，脊柱保持中立，不要塌腰",
    ],
    breathing: "下蹲吸气 2 秒，起身呼气 2 秒",
    commonErrors: ["膝内扣", "塌腰或过度挺腰", "重心前移、脚跟离地"],
    reference: "运动解剖学 · 下肢篇（知识库 EX-001）",
    image: `${IMG}/01-bodyweight-squat.svg`,
  },
  俯卧撑: {
    name: "俯卧撑（含跪姿退阶）",
    muscles: ["胸大肌", "肱三头肌", "三角肌前束"],
    steps: [
      "手在肩正下方，略宽于肩",
      "头、背、髋、脚跟成一条直线，腹部收紧",
      "肘部斜向后约 45°，胸口接近地面",
      "推起时肩胛骨自然前伸，不要耸肩",
    ],
    breathing: "下放吸气，推起呼气",
    commonErrors: ["塌腰、核心没收紧", "手肘 90° 外展", "低头看地"],
    reference: "运动解剖学 · 上肢推（知识库 EX-004）",
    image: `${IMG}/04-push-up.svg`,
  },
  平板支撑: {
    name: "前臂平板支撑",
    muscles: ["腹横肌", "腹直肌", "竖脊肌"],
    steps: [
      "前臂撑地，肘在肩正下方",
      "脚尖踩地，身体从头到脚跟成一条直线",
      "臀部不翘不塌，腹部轻收",
      "保持均匀呼吸，不要憋气",
    ],
    breathing: "自然呼吸，鼻吸口呼",
    commonErrors: ["塌腰", "撅臀", "憋气、耸肩"],
    reference: "运动解剖学 · 核心篇（知识库 EX-005）",
    image: `${IMG}/05-forearm-plank.svg`,
  },
  划船: {
    name: "哑铃单臂划船",
    muscles: ["背阔肌", "斜方肌中束", "肱二头肌"],
    steps: [
      "一手撑凳，背部平直，重心稳定",
      "先启动肩胛骨后缩，再屈肘拉起",
      "肘部贴近身体，拉至腰侧",
      "下放时控制 2 秒，不要甩",
    ],
    breathing: "拉起呼气，下放吸气",
    commonErrors: ["借力摆动", "耸肩", "只用手臂不启动背部"],
    reference: "运动解剖学 · 上肢拉（知识库 EX-008）",
    image: `${IMG}/08-dumbbell-row.svg`,
  },
  臀桥: {
    name: "臀桥",
    muscles: ["臀大肌", "腘绳肌", "核心"],
    steps: [
      "仰卧屈膝，脚跟离臀部约一掌距离",
      "脚跟发力，臀部收紧抬起骨盆",
      "躯干与大腿成一条直线，不要顶腰",
      "顶点停 1 秒，缓慢下落",
    ],
    breathing: "抬起呼气，下落吸气",
    commonErrors: ["腰部代偿", "膝盖内扣", "幅度过大顶腰"],
    reference: "运动解剖学 · 下肢篇（知识库 EX-002）",
    image: `${IMG}/02-glute-bridge.svg`,
  },
};

/* ------------------------------------------------------------------ */
/* 动作纠错                                                            */
/* ------------------------------------------------------------------ */

const SQUAT_REPORT: CorrectionReport = {
  id: "corr-squat",
  exerciseName: "自重深蹲",
  overallAssessment: "整体节奏不错，但膝盖轨迹需要调整，否则练久了容易膝前侧不适。",
  issues: [
    {
      id: "sq-1",
      bodyPart: "膝盖",
      severity: "moderate",
      problem: "下蹲到底时双膝向内扣，膝盖没有对准脚尖。",
      correction: "下蹲时主动把膝盖推向脚尖外侧，可在膝盖上方套一条弹力带做对抗。",
      reference: "/images/errors/EP-003-knee-valgus.svg",
    },
    {
      id: "sq-2",
      bodyPart: "腰部",
      severity: "mild",
      problem: "最低点腰部略微放松，出现一点点塌腰。",
      correction: "下蹲全程保持腹部轻微收紧，肋骨下沉，想象肚脐向脊柱靠拢。",
    },
  ],
  safetyNote: "如果膝盖前侧已经出现持续疼痛，请先停止负重训练并咨询医生。",
  createdAt: "2026-11-07T10:20:00+08:00",
};

const PLANK_REPORT: CorrectionReport = {
  id: "corr-plank",
  exerciseName: "前臂平板支撑",
  overallAssessment: "支撑高度合适，但核心没有完全收紧，腰部压力偏大。",
  issues: [
    {
      id: "pl-1",
      bodyPart: "腰部",
      severity: "moderate",
      problem: "臀部略高、腰部下塌，身体没有成一条直线。",
      correction: "收紧腹部和臀部，尾骨微微内收，让头、背、髋、脚跟成一条线。",
      reference: "/images/errors/EP-001-lumbar-hyperextension.svg",
    },
    {
      id: "pl-2",
      bodyPart: "肩颈",
      severity: "mild",
      problem: "肩膀耸起，颈部前伸。",
      correction: "肩胛骨下沉，耳朵远离肩膀，视线看向双手前方地面。",
    },
  ],
  createdAt: "2026-11-05T19:05:00+08:00",
};

function liveReport(description: string): CorrectionReport {
  const exerciseName = description.includes("深蹲")
    ? "自重深蹲"
    : description.includes("平板")
    ? "前臂平板支撑"
    : "俯卧撑";
  const base: CorrectionReport =
    exerciseName === "自重深蹲"
      ? clone(SQUAT_REPORT)
      : exerciseName === "前臂平板支撑"
      ? clone(PLANK_REPORT)
      : {
          id: "corr-pushup",
          exerciseName: "俯卧撑",
          overallAssessment: "俯卧撑整体不错，但有一个关键问题需要调整。",
          issues: [
            {
              id: "pu-1",
              bodyPart: "腰部",
              severity: "severe",
              problem: "塌腰，核心未收紧，骨盆前倾，腰椎压力集中。",
              correction: "收紧腹部和臀部，身体成一条直线，想象肚脐向脊柱靠拢。",
              reference: "/images/errors/EP-001-lumbar-hyperextension.svg",
            },
            {
              id: "pu-2",
              bodyPart: "肘部",
              severity: "moderate",
              problem: "手肘外展角度过大，接近 90°。",
              correction: "手肘与身体保持约 45° 夹角，避免 90° 外展。",
              reference: "/images/errors/EP-008-elbow-flare.svg",
            },
            {
              id: "pu-3",
              bodyPart: "头部",
              severity: "mild",
              problem: "低头看地，颈椎前伸。",
              correction: "下巴微收，视线看向前下方约 30 cm 处。",
              reference: "/images/errors/EP-010-head-forward.svg",
            },
          ],
          safetyNote: "如有手腕或肩部持续疼痛，建议停止训练并就医检查。",
          createdAt: new Date().toISOString(),
        };
  base.id = `corr-${Date.now()}`;
  base.createdAt = new Date().toISOString();
  return base;
}

export async function analyzeCorrection(
  input: { photoUrl?: string; description: string },
  onEvent: (e: StreamEvent) => void,
  signal?: AbortSignal
): Promise<CorrectionReport> {
  if (!input.photoUrl && !input.description.trim()) {
    throw new Error("请先选择一张训练照片，或补充一句说明");
  }

  onEvent({ type: "thinking", content: "正在识别动作与拍摄角度…" });
  await wait(700, signal);

  onEvent({ type: "tool_call", tool: "analyze_posture", label: "比对图片与知识库姿态要点", status: "running" });
  await wait(900, signal);
  onEvent({ type: "tool_call", tool: "analyze_posture", label: "比对知识库姿态要点", status: "done", elapsedMs: 900 });

  const report = liveReport(input.description);
  report.photoUrl = input.photoUrl;

  const lines = ["先看整体：", report.overallAssessment, "下面按严重程度列出需要改的点。"];
  for (const line of lines) {
    for (const chunk of chunkText(line)) {
      await wait(26, signal);
      onEvent({ type: "text", content: chunk });
    }
  }

  onEvent({ type: "correction", data: report });
  onEvent({ type: "done" });
  return report;
}

export async function fetchCorrectionHistory(signal?: AbortSignal): Promise<CorrectionHistoryItem[]> {
  await wait(350, signal);
  return [
    { id: "corr-pushup-demo", exerciseName: "俯卧撑", createdAt: "2026-12-02T20:10:00+08:00", topSeverity: "severe" },
    { id: "corr-squat", exerciseName: "自重深蹲", createdAt: "2026-11-07T10:20:00+08:00", topSeverity: "moderate" },
    { id: "corr-plank", exerciseName: "前臂平板支撑", createdAt: "2026-11-05T19:05:00+08:00", topSeverity: "moderate" },
  ];
}

export async function fetchCorrectionDetail(id: string, signal?: AbortSignal): Promise<CorrectionReport> {
  await wait(300, signal);
  if (id === "corr-squat") return clone(SQUAT_REPORT);
  if (id === "corr-plank") return clone(PLANK_REPORT);
  const report = liveReport("俯卧撑");
  report.id = id;
  return report;
}

/* ------------------------------------------------------------------ */
/* 对话流                                                              */
/* ------------------------------------------------------------------ */

function chunkText(text: string): string[] {
  const chunks: string[] = [];
  let i = 0;
  while (i < text.length) {
    const size = 2 + (i % 3);
    chunks.push(text.slice(i, i + size));
    i += size;
  }
  return chunks;
}

interface ReplyScript {
  thinking: string;
  tool?: { name: string; label: string };
  text: string;
  card?: import("../types").RichCard;
}

function scriptFor(message: string): ReplyScript {
  const text = message.trim();
  const wantsPlan = /计划|安排|课表|怎么练/.test(text);
  const wantsCorrection = /纠错|姿势|照片|动作对不对/.test(text);

  if (wantsPlan) {
    return {
      thinking: "正在根据你的目标、每周天数与器械排计划…",
      tool: { name: "generate_plan", label: "结合档案生成周计划" },
      text:
        "按你现在「初级 · 减脂 · 每周 4 天」的档案，我给你排了 4 个训练日，都在 30–50 分钟之间。\n\n" +
        "每个动作都标了组数、次数和组间休息，先按这个节奏练两周，觉得轻了再告诉我加量。",
      card: {
        kind: "plan",
        planId: "plan-current",
        headline: "本周 4 练：胸 / 背 / 腿 / 核心",
        weeklyDays: 4,
        focuses: ["胸+三头", "背+二头", "腿+肩", "核心+激活"],
      },
    };
  }

  if (wantsCorrection) {
    return {
      thinking: "正在准备姿势分析的要点…",
      tool: { name: "prepare_correction", label: "调取常见错误姿势知识" },
      text:
        "拍一张能看见全身的照片就行：侧面或斜前方 45°，光线够亮，别开美颜。\n\n" +
        "在「动作纠错」页上传后，我会按严重程度列出问题、怎么改，以及参考示意图。",
      card: {
        kind: "correction",
        exerciseName: "俯卧撑",
        issueCount: 3,
        severeCount: 1,
      },
    };
  }

  const key = Object.keys(EXERCISE_LIB).find((k) => text.includes(k));
  if (key) {
    const ex = EXERCISE_LIB[key];
    return {
      thinking: `正在检索「${ex.name}」的标准动作要点…`,
      tool: { name: "query_exercise", label: "查询知识库动作条目" },
      text: `找到了「${ex.name}」的条目，先记住一句话：${ex.steps[1] ?? ex.steps[0]}。\n\n下面是完整要点，练的时候照着做就行。`,
      card: { kind: "exercise", ...ex },
    };
  }

  if (/你好|hi|hello|嗨/i.test(text)) {
    return {
      thinking: "打个招呼…",
      text:
        "你好！我是 FitPulse 智能教练。\n\n" +
        "我可以帮你：\n- 查动作的标准要领和常见错误\n- 按你的目标和器械排训练计划\n- 看照片帮你纠动作\n\n先说说你今天想练哪儿？",
    };
  }

  return {
    thinking: "理解一下你的问题…",
    text:
      "这个问题我还没把握答准，换个说法试试？\n\n" +
      "比如直接问我「深蹲怎么做」「帮我排个一周计划」，或者去「动作纠错」页传张照片。",
  };
}

export async function streamChat(
  input: {
    message: string;
    images: string[];
    sessionId: string;
    onEvent: (e: StreamEvent) => void;
    signal?: AbortSignal;
  }
): Promise<void> {
  const { message, onEvent, signal } = input;

  if (message.trim() === "/error") {
    onEvent({ type: "thinking", content: "正在理解你的问题…" });
    await wait(600, signal);
    onEvent({ type: "text", content: "我先看看" });
    await wait(400, signal);
    onEvent({ type: "error", error: { code: 50001, message: "智能教练暂时繁忙，请稍后再问" } });
    return;
  }

  const script = scriptFor(message);

  onEvent({ type: "thinking", content: script.thinking });
  await wait(650, signal);

  if (script.tool) {
    onEvent({ type: "tool_call", tool: script.tool.name, label: script.tool.label, status: "running" });
    await wait(850, signal);
    onEvent({
      type: "tool_call",
      tool: script.tool.name,
      label: script.tool.label,
      status: "done",
      elapsedMs: 850,
    });
  }

  const firstParagraph = script.text.split("\n\n")[0];
  for (const chunk of chunkText(firstParagraph)) {
    await wait(24, signal);
    onEvent({ type: "text", content: chunk });
  }

  if (script.card) {
    await wait(180, signal);
    onEvent({ type: "card", data: script.card });
  }

  const rest = script.text.slice(firstParagraph.length);
  if (rest) {
    for (const chunk of chunkText(rest)) {
      await wait(16, signal);
      onEvent({ type: "text", content: chunk });
    }
  }

  onEvent({ type: "done" });
}

/* ------------------------------------------------------------------ */
/* 图片上传                                                            */
/* ------------------------------------------------------------------ */

export async function uploadImage(blob: Blob, signal?: AbortSignal): Promise<string> {
  await wait(300, signal);
  // mock 模式没有对象存储，直接给一个本地预览地址；真实实现见 dataSource.httpSource
  return URL.createObjectURL(blob);
}
