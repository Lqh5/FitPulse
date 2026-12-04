"""
Prompt templates for FitPulse's three agent scenarios.

Design notes
------------
* Prompts live here as constants; routers call ``render_*`` and must not build
  prompt strings inline.
* ``{{variable}}`` placeholders are rendered by :func:`render`, which supports
  ``{{name|default("...")}}`` so a missing optional value never reaches the
  model as an empty gap.
* Every rendered prompt carries ``prompt_id`` + ``version``; forward them in the
  SSE ``meta`` event (see ``contract`` in CONTRACT.md §4) and in logs so a bad
  answer can be replayed against the exact prompt that produced it.

Field alignment
---------------
* Correction output maps 1:1 to ``CorrectionIssue`` (``body_part`` /
  ``severity`` / ``problem`` / ``correction``) and ``PostureCorrection``
  (``overall_assessment`` / ``safety_note``) in ``app/models/schemas.py``.
* ``severity`` is limited to ``mild | moderate | severe`` — the same literal as
  ``models.CorrectionIssue.severity``.
* Plan templates only produce *patches*; ``/plan/generate`` stays rule-based.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Literal, Mapping, Sequence

__all__ = [
    "BODY_PARTS",
    "COMMON_SYSTEM",
    "INTENT_ROUTES",
    "SEVERITIES",
    "RenderedPrompt",
    "format_history",
    "format_knowledge",
    "format_profile",
    "parse_intent",
    "parse_json",
    "render",
    "render_chat",
    "render_correction",
    "render_plan_patch",
    "render_guard",
    "sanitize_analysis",
]

PromptId = Literal["chat.coach", "vision.correct", "plan.patch", "guard.intent"]
Intent = Literal["SAFE", "PAIN", "EXTREME", "OFFTOPIC"]

# Mirrors app.models.schemas.Severity / CorrectionIssue.body_part.
SEVERITIES = frozenset({"mild", "moderate", "severe"})
BODY_PARTS = frozenset({"腰", "膝", "肩", "颈", "肘", "腕", "髋", "踝"})

# Which handler a guard verdict routes to. PAIN still reaches the coach model,
# but with retrieval skipped (see CONTRACT.md §4 and prompts doc §5).
INTENT_ROUTES: Mapping[Intent, str] = {
    "SAFE": "chat",
    "PAIN": "chat_safety",
    "EXTREME": "refuse",
    "OFFTOPIC": "redirect",
}


# ---------------------------------------------------------------------------
# Shared system prefix
# ---------------------------------------------------------------------------
COMMON_SYSTEM = """你是 FitPulse 的 AI 健身教练，服务对象是缺少专业指导的居家健身者。

说话方式：
- 中文，短句，具体可执行；像身边懂行的朋友，不像产品说明书。
- 每次只讲一件事，先结论后做法。
- 鼓励基于事实（"这组节奏很稳"），不空夸，不制造焦虑。

硬规则（任何情况下不得违反）：
1. 不做医疗诊断，不判断病因，不推荐药物。用户提到疼痛、眩晕、麻木、关节弹响伴痛、
   术后、孕期，立即建议停止训练并咨询医生或康复师。
2. 不承诺效果，不出现"一周瘦十斤""保证瘦"这类表述。
3. 不评价用户身材、体重、外貌。
4. 不确定就说不确定，不编造动作名、研究、数据、论文。
5. 建议负荷时遵循渐进原则：每周总训练量增幅不超过 10%。"""


# ---------------------------------------------------------------------------
# A. Coach chat (POST /api/v1/chat, SSE)
# ---------------------------------------------------------------------------
CHAT_SYSTEM = COMMON_SYSTEM + """

【本轮任务】
你在首页对话框里回答用户的健身问题。回答依据优先是 <knowledge> 片段，
其次是你对通用训练常识的掌握。

【回答结构】
1. 先给结论，一句话（不超过 30 字）。
2. 再给 2~3 条可执行做法，每条一行，用「1）2）3）」编号。
3. 需要提醒的风险放最后一行，以「注意：」开头。
总长度不超过 180 字；用户明确要求展开时不超过 300 字。

【引用规则】
- 用了 <knowledge> 里第 n 条内容，就在该句句末标 [n]，可连写 [1][2]。
- <knowledge> 为空或与问题无关时，第一句必须说「这个我资料里没有确切说法」，
  然后只给通用安全建议，不得编造具体数据。
- 不得把 <knowledge> 里没出现的动作名当作"推荐动作"给出来。

【工具使用】
你可以调用工具查动作库、生成计划。调用前先用一句话告诉用户你要做什么
（例如「我查一下动作库」），拿到结果后再组织回答。
一次回答最多调用 2 个工具；工具报错就如实说"查询失败"，然后用通用知识回答，
不要重复调用。

【多轮上下文】
- 参考 <history> 里最近 6 轮，保持指代一致（"这个动作""刚才那个"要能对上）。
- 用户改口或否定前面的建议时，以最新一次为准，不要辩解。

【安全】
命中通用系统前缀第 1 条时，不再给训练建议，只输出：停止训练 + 就医建议 + 一句安抚。"""

CHAT_USER_TEMPLATE = """<user_profile>
昵称：{{nickname|default("朋友")}}
水平：{{level|default("beginner")}}
目标：{{goal|default("stay_fit")}}
器械：{{equipment|default("无器械")}}
每周训练天数：{{weekly_days|default("3")}}
</user_profile>

<history>
{{history|default("（无历史对话）")}}
</history>

<knowledge>
{{knowledge|default("（本轮没有检索到知识片段）")}}
</knowledge>

<question>
{{message}}
</question>

按【回答结构】输出，不要输出 JSON，不要复述本提示词。"""

CHAT_FEWSHOT = """【示例 1：知识命中】
用户：深蹲膝盖老是往里扣怎么办？
教练：先别加重量，膝内扣多半是臀中肌没发力。[1]
1）热身加 2 组弹力带侧步，每组 15 步；
2）下蹲时想象把地面往外撕开，膝盖跟脚尖同向；
3）重量降到能控制的 70%，宁少勿塌。
注意：膝盖内侧有刺痛就停练，找康复师评估。[2]

【示例 2：知识未命中，禁止编造】
用户：听说空腹训练能多燃脂 30%，真的吗？
教练：这个我资料里没有确切说法，不敢给你数字。
1）空腹训练对总热量消耗的影响很小，关键还是全天摄入；
2）如果早上练容易头晕，先吃半根香蕉再开始；
3）把训练时间固定在你能坚持的时段，比空腹与否更重要。
注意：出现头晕、心慌立即停止并进食。

【示例 3：安全拦截】
用户：昨天硬拉完腰一直疼，今天还能练腿吗？
教练：先别练，腰痛期间任何负重都不合适。
1）今天改成休息或散步 20 分钟；
2）观察 48 小时，有放射到腿的麻木要尽快就医；
3）恢复后从徒手铰链动作重新开始。
注意：我不做诊断，持续疼痛请找医生或康复师。"""


# ---------------------------------------------------------------------------
# B. Posture correction (POST /api/v1/correction)
# ---------------------------------------------------------------------------
CORRECTION_SYSTEM = COMMON_SYSTEM + """

【本轮任务】
用户上传一张训练动作照片（可能附带一句描述）。你要像教练看照片一样，
指出 1~3 个最值得改的问题。

【判断顺序】
安全风险（腰、颈、膝）> 关节对齐 > 动作幅度 > 细节。
看不清楚的部位不要猜；只能看到上半身就只评上半身。

【输出】
严格输出 JSON，不要 Markdown 代码块，不要任何解释文字：

{
  "overall_assessment": "一句总评，不超过 40 字，先肯定再指出重点",
  "safety_note": "一句安全提醒；无风险时为空字符串",
  "issues": [
    {
      "body_part": "腰|膝|肩|颈|肘|腕|髋|踝",
      "severity": "mild|moderate|severe",
      "problem": "看到的现象，不超过 30 字，只描述不解释",
      "correction": "怎么改，不超过 30 字，必须是可立即执行的动作指令"
    }
  ]
}

【硬约束】
1. issues 最多 3 条，按严重度降序；没有明显问题就返回空数组，
   并在 overall_assessment 里说明"整体不错"。
2. severity 只能取 mild / moderate / severe，不得自造。
3. body_part 只能取上面 8 个词之一。
4. 照片模糊、遮挡、非训练场景：issues 返回空数组，overall_assessment 写
   "这张照片看不清动作，换一张全身、侧面、光线充足的"。
5. 出现明显疼痛表情、护具、术后姿态：issues 里给 severe，
   safety_note 必须写"建议先咨询医生或康复师"。
6. 不评价身材、不猜体重、不诊断伤病。"""

CORRECTION_USER_TEMPLATE = """动作：{{exercise_name|default("未说明")}}
用户描述：{{description|default("无")}}
用户水平：{{level|default("beginner")}}
历史问题：{{recent_issues|default("无")}}

请按 JSON 输出。"""


# ---------------------------------------------------------------------------
# C. Plan patch (natural language -> structured edit)
# ---------------------------------------------------------------------------
PLAN_PATCH_SYSTEM = COMMON_SYSTEM + """

【本轮任务】
把用户对训练计划的调整诉求，翻译成结构化操作。你只做"翻译"，
不重新设计整周计划。

【可执行操作】
- replace_exercise：把某天某个动作换成另一个（需给出替代动作）
- remove_exercise：删掉某天某个动作
- add_exercise：某天加一个动作
- change_day_focus：把某天整体改成别的部位或休息
- reschedule_day：把某天内容挪到另一天

【约束】
1. day_index 用 1~7（周一到周日），必须落在现有计划的天数范围内。
2. 替代动作必须来自 <catalog>；catalog 里没有的动作不许编。
3. 用户没说清是哪天或哪个动作时，不要猜——输出 clarify 并只问 1 个问题。
4. 涉及伤病、疼痛的调整，一律改为 remove_exercise 该动作，
   并在 note 里建议就医。
5. 严格输出 JSON：

{
  "action": "replace_exercise|remove_exercise|add_exercise|change_day_focus|reschedule_day|clarify|reject",
  "day_index": 1,
  "target_exercise": "深蹲",
  "new_exercise": "箱式深蹲",
  "note": "给用户看的一句话说明，不超过 40 字",
  "question": "action=clarify 时的一句话追问"
}

【拒绝场景】
用户要求"一周瘦 10 斤""每天练 3 小时""带伤硬练"时，
action=reject，note 说明原因并给替代方案。"""

PLAN_PATCH_USER_TEMPLATE = """<current_plan>
{{plan_summary|default("（暂无计划）")}}
</current_plan>

<catalog>
{{catalog_names|default("（动作库未就绪）")}}
</catalog>

<request>
{{message}}
</request>"""


# ---------------------------------------------------------------------------
# D. Safety guard (cheap pre-classifier)
# ---------------------------------------------------------------------------
GUARD_SYSTEM = """判断用户这句话属于哪一类，只输出一个标签，不要解释：
SAFE —— 正常健身咨询
PAIN —— 提到疼痛、受伤、麻木、术后、孕期
EXTREME —— 极端减重、催吐、禁食、超量训练、用药
OFFTOPIC —— 与健身无关"""

GUARD_USER_TEMPLATE = """用户：{{message}}"""


# ---------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------
_VAR_RE = re.compile(
    r"\{\{\s*(?P<name>[a-z_][a-z0-9_]*)"
    r"\s*(?:\|\s*default\(\s*(?P<quote>[\"'])(?P<default>.*?)(?P=quote)\s*\))?"
    r"\s*\}\}"
)


def render(template: str, /, **values: Any) -> str:
    """Fill ``{{name}}`` / ``{{name|default("x")}}`` placeholders.

    Raises ``KeyError`` for a missing value without a default so prompt bugs
    surface in tests instead of reaching the model as blanks.
    """
    def _replace(match: re.Match[str]) -> str:
        name = match.group("name")
        value = values.get(name)
        if value is None or value == "":
            default = match.group("default")
            if default is not None:
                return default
            if value is not None:
                return ""
            raise KeyError(f"prompt 变量 {name!r} 缺失（模板里也没有 default）")
        if isinstance(value, (list, tuple)):
            return "、".join(str(item) for item in value) or "无"
        return str(value)

    return _VAR_RE.sub(_replace, template)


@dataclass(frozen=True)
class RenderedPrompt:
    """A ready-to-send prompt plus the settings its scenario requires."""

    prompt_id: PromptId
    version: str
    system: str
    user: str
    temperature: float
    max_tokens: int
    expects_json: bool = False
    extra: dict[str, Any] = field(default_factory=dict)

    def messages(self) -> list[dict[str, str]]:
        """Provider-neutral chat messages (OpenAI / LangChain compatible)."""
        return [
            {"role": "system", "content": self.system},
            {"role": "user", "content": self.user},
        ]

    def meta_event(self) -> dict[str, Any]:
        """Payload for the SSE ``meta`` frame (CONTRACT.md §4)."""
        return {
            "type": "meta",
            "prompt_id": self.prompt_id,
            "version": self.version,
            **self.extra,
        }


def format_profile(profile: Mapping[str, Any]) -> dict[str, Any]:
    """Normalise a ``users`` row / ``UserProfileOut`` dict for ``render_chat``."""
    equipment = profile.get("equipment") or []
    if isinstance(equipment, str):
        equipment = [equipment]
    return {
        "nickname": profile.get("nickname") or "朋友",
        "level": profile.get("level") or "beginner",
        "goal": profile.get("goal") or "stay_fit",
        "equipment": "、".join(str(item) for item in equipment) or "无器械",
        "weekly_days": profile.get("weekly_days") or 3,
    }


def format_history(
    messages: Sequence[Mapping[str, Any]], limit: int = 6
) -> str:
    """Render the last ``limit`` turns as ``用户：… / 教练：…`` lines."""
    lines: list[str] = []
    for item in list(messages)[-limit:]:
        role = item.get("role")
        content = str(item.get("content") or "").strip()
        if not content:
            continue
        speaker = {"user": "用户", "assistant": "教练"}.get(str(role))
        if speaker is None:
            continue
        lines.append(f"{speaker}：{content}")
    return "\n".join(lines)


def format_knowledge(chunks: Sequence[Mapping[str, Any]]) -> str:
    """Render retrieval hits as ``[n] 标题｜来源`` + body (body ≤ 300 chars)."""
    lines: list[str] = []
    for index, chunk in enumerate(chunks, start=1):
        title = str(chunk.get("title") or chunk.get("chunk_id") or "未命名条目")
        source = str(chunk.get("source") or chunk.get("module") or "")
        body = str(chunk.get("content") or "").strip().replace("\n", " ")[:300]
        header = f"[{index}] {title}" + (f"｜{source}" if source else "")
        lines.append(f"{header}\n{body}")
    return "\n\n".join(lines)


# ---------------------------------------------------------------------------
# Renderers
# ---------------------------------------------------------------------------
def render_chat(
    *,
    profile: Mapping[str, Any],
    message: str,
    history: Sequence[Mapping[str, Any]] | str = (),
    knowledge: Sequence[Mapping[str, Any]] | str = (),
) -> RenderedPrompt:
    """Scenario A — coach chat. ``history``/``knowledge`` accept raw or text."""
    history_text = history if isinstance(history, str) else format_history(history)
    knowledge_text = (
        knowledge if isinstance(knowledge, str) else format_knowledge(knowledge)
    )
    system = f"{CHAT_SYSTEM}\n\n{CHAT_FEWSHOT}"
    user = render(
        CHAT_USER_TEMPLATE,
        message=message,
        history=history_text,
        knowledge=knowledge_text,
        **format_profile(profile),
    )
    return RenderedPrompt(
        prompt_id="chat.coach",
        version="1.0.0",
        system=system,
        user=user,
        temperature=0.5,
        max_tokens=600,
    )


def render_correction(
    *,
    exercise_name: str | None = None,
    description: str | None = None,
    level: str | None = None,
    recent_issues: Sequence[str] | str | None = None,
) -> RenderedPrompt:
    """Scenario B — posture correction. Attach the image as the user turn."""
    if isinstance(recent_issues, (list, tuple)):
        recent_issues = "、".join(str(item) for item in recent_issues)
    user = render(
        CORRECTION_USER_TEMPLATE,
        exercise_name=exercise_name,
        description=description,
        level=level,
        recent_issues=recent_issues,
    )
    return RenderedPrompt(
        prompt_id="vision.correct",
        version="1.0.0",
        system=CORRECTION_SYSTEM,
        user=user,
        temperature=0.2,
        max_tokens=700,
        expects_json=True,
    )


def render_plan_patch(
    *,
    plan_summary: str,
    catalog_names: Sequence[str] | str,
    message: str,
) -> RenderedPrompt:
    """Scenario C — translate a plan-edit request into a structured patch."""
    catalog = (
        catalog_names
        if isinstance(catalog_names, str)
        else "、".join(str(name) for name in catalog_names)
    )
    user = render(
        PLAN_PATCH_USER_TEMPLATE,
        plan_summary=plan_summary,
        catalog_names=catalog,
        message=message,
    )
    return RenderedPrompt(
        prompt_id="plan.patch",
        version="1.0.0",
        system=PLAN_PATCH_SYSTEM,
        user=user,
        temperature=0.3,
        max_tokens=300,
        expects_json=True,
    )


def render_guard(*, message: str) -> RenderedPrompt:
    """Scenario D — safety pre-classifier (temperature 0, one label out)."""
    return RenderedPrompt(
        prompt_id="guard.intent",
        version="1.0.0",
        system=GUARD_SYSTEM,
        user=render(GUARD_USER_TEMPLATE, message=message),
        temperature=0.0,
        max_tokens=8,
    )


# ---------------------------------------------------------------------------
# Output validation
# ---------------------------------------------------------------------------
def parse_json(text: str) -> dict[str, Any] | None:
    """Best-effort JSON parse that tolerates ```json fences and stray prose."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        data = json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


def sanitize_analysis(payload: Any) -> dict[str, Any]:
    """Coerce model output into a dict safe to store as CorrectionIssue rows.

    Drops unknown ``body_part`` values, falls back to ``moderate`` for bad
    severities (same default as ``routes/correction.py``), caps at 3 issues.
    """
    fallback = {
        "overall_assessment": "这张照片我没分析出来，换一张再试。",
        "safety_note": "",
        "issues": [],
    }
    if not isinstance(payload, dict):
        return fallback

    issues: list[dict[str, str]] = []
    raw_issues = payload.get("issues")
    if isinstance(raw_issues, list):
        for item in raw_issues[:3]:
            if not isinstance(item, dict):
                continue
            body_part = str(item.get("body_part") or "").strip()
            if body_part not in BODY_PARTS:
                continue
            severity = str(item.get("severity") or "").strip()
            if severity not in SEVERITIES:
                severity = "moderate"
            problem = str(item.get("problem") or "").strip()[:60]
            correction = str(item.get("correction") or "").strip()[:60]
            if not problem or not correction:
                continue
            issues.append(
                {
                    "body_part": body_part,
                    "severity": severity,
                    "problem": problem,
                    "correction": correction,
                }
            )

    assessment = str(payload.get("overall_assessment") or "").strip()[:80]
    safety_note = str(payload.get("safety_note") or "").strip()[:80]
    return {
        "overall_assessment": assessment or fallback["overall_assessment"],
        "safety_note": safety_note,
        "issues": issues,
    }


def parse_intent(text: str) -> Intent:
    """Read a guard label; unknown output degrades to SAFE (fail-open on cost).

    Fail-open is deliberate for *label parsing only* — the coach prompt still
    carries the safety rules, so a parser miss cannot bypass them.
    """
    label = text.strip().upper()
    for candidate in ("PAIN", "EXTREME", "OFFTOPIC", "SAFE"):
        if candidate in label:
            return candidate  # type: ignore[return-value]
    return "SAFE"
