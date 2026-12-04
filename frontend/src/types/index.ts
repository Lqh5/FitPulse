/**
 * 领域类型 — 与 CONTRACT.md 第三节数据模型一一对应
 * Issue #8 / #15（张智轩）
 *
 * 约定：前端内部一律 camelCase，与后端 snake_case 的转换放在 services/dataSource.ts。
 */

export type Level = "beginner" | "intermediate" | "advanced";
export type Goal = "lose_weight" | "build_muscle" | "stay_fit";
export type EquipmentKey =
  | "bodyweight"
  | "yoga_mat"
  | "resistance_band"
  | "dumbbell"
  | "kettlebell"
  | "pull_up_bar";
export type Severity = "mild" | "moderate" | "severe";

/* ---------------- 用户 ---------------- */

export interface UserProfile {
  nickname: string;
  avatarUrl: string;
  level: Level;
  goal: Goal;
  equipment: EquipmentKey[];
  /** 每周训练天数 1–7 */
  weeklyDays: number;
}

export interface UserStats {
  /** 本周已训练天数 */
  weeklyDays: number;
  /** 累计训练次数 */
  totalSessions: number;
  /** 累计训练时长（小时） */
  totalHours: number;
  /** 累计消耗（kcal） */
  totalKcal: number;
  /** 本周计划完成率 0–100 */
  weeklyCompletion: number;
}

/* ---------------- 训练计划 ---------------- */

export interface PlanExercise {
  id: string;
  name: string;
  sets: number;
  /** 次数既可能是「12 次」也可能是「40 秒」，保留字符串 */
  reps: string;
  restSeconds: number;
  done: boolean;
  image?: string;
}

export interface PlanDay {
  /** 1–7，周一为 1 */
  dayIndex: number;
  focus: string;
  estimatedMinutes: number;
  exercises: PlanExercise[];
}

export interface TrainingPlan {
  id: string;
  /** 本周周一 ISO 日期 */
  weekStart: string;
  /** -1 上周 / 0 本周 / 1 下周 */
  weekOffset: -1 | 0 | 1;
  days: PlanDay[];
}

/* ---------------- 对话 ---------------- */

export interface ExerciseCard {
  kind: "exercise";
  name: string;
  muscles: string[];
  steps: string[];
  breathing: string;
  commonErrors: string[];
  reference: string;
  image?: string;
}

export interface PlanCard {
  kind: "plan";
  planId: string;
  headline: string;
  weeklyDays: number;
  focuses: string[];
}

export interface CorrectionCard {
  kind: "correction";
  exerciseName: string;
  issueCount: number;
  severeCount: number;
}

export type RichCard = ExerciseCard | PlanCard | CorrectionCard;

export interface ToolCallInfo {
  id: string;
  tool: string;
  label: string;
  status: "running" | "done";
  elapsedMs?: number;
}

export interface ChatImage {
  id: string;
  /** 预览地址；发送前会换成上传后拿到的 URL */
  url: string;
  name: string;
  /** 压缩后的文件，接真实上传时用 */
  blob?: Blob;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  status: "complete" | "streaming" | "error";
  images?: ChatImage[];
  card?: RichCard;
  toolCalls?: ToolCallInfo[];
  /** 模型思考中的一句话，done 后清空 */
  thinking?: string;
  errorMessage?: string;
}

/* ---------------- 动作纠错 ---------------- */

export interface CorrectionIssue {
  id: string;
  bodyPart: string;
  severity: Severity;
  problem: string;
  correction: string;
  /** 参考示意图，缺省时用动作示意图占位 */
  reference?: string;
}

export interface CorrectionReport {
  id: string;
  exerciseName: string;
  overallAssessment: string;
  issues: CorrectionIssue[];
  safetyNote?: string;
  createdAt: string;
  photoUrl?: string;
}

export interface CorrectionHistoryItem {
  id: string;
  exerciseName: string;
  createdAt: string;
  topSeverity: Severity;
}
