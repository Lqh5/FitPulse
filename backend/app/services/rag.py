"""
RAG Service — Chroma vector search + knowledge retrieval
Issue #6（马锦城 · 102401328，GitHub Issue #13）

管线：
    FitPulse-KnowledgeBase/*.md（YAML frontmatter + 固定 H2 章节）
        → 按 H2 切块（每块拼接名称/别名/属性，避免“呼吸”“起始位”这类短标题丢失上下文）
        → Embedding（OpenAI 兼容接口；离线环境可用哈希向量兜底）
        → Chroma collection "knowledge_vectors"（cosine）
    查询：query → Embedding → Chroma 取 top-(k×4) 候选 → 重排序（别名命中加权 + 阈值过滤）→ top-k

对外接口（供 #9 编排层 / #7 路由层调用）：
    rag_service.search(query, module=None, top_k=5, threshold=0.6, exercise_id=None)
    rag_service.rag_search(query, top_k=5, filters={"module": ..., "exercise_id": ...}, min_score=0.6)
    rag_service.asearch(...)                      # search 的异步封装（FastAPI 异步路由内使用）
    rag_service.index_knowledge_base(base_path)   # 由 scripts/init_knowledge_base.py 调用
    rag_service.upsert_records([...])             # 后台新增知识条目后向量化
    rag_service.format_context(chunks)           # 拼成可直接注入 LLM 上下文的文本
    rag_service.health() / stats()               # 供 /health 与后台仪表盘观测（NFR-24）

返回片段字段（与 docs/contributions/林祺皓_工具Schema与Agent流程编排设计.md §6.1 契约一致）：
    chunk_id, module, exercise_id, content, source, score（另附 exercise_name, section, rank_score, metadata）
"""
from __future__ import annotations

import asyncio
import contextlib
import hashlib
import logging
import math
import posixpath
import re
import time
import unicodedata
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

import httpx
import yaml

from app.config import settings

logger = logging.getLogger(__name__)

# ============================================================
# 常量：模块 / 目录映射
# ============================================================
MODULE_STANDARD_ACTION = "standard_action"      # 标准动作
MODULE_MUSCLE_ACTIVATION = "muscle_activation"  # 肌肉发力
MODULE_ERROR_HARM = "error_harm"                # 错误姿势
KB_MODULES: Tuple[str, ...] = (
    MODULE_STANDARD_ACTION,
    MODULE_MUSCLE_ACTIVATION,
    MODULE_ERROR_HARM,
)


@dataclass(frozen=True)
class ModuleSpec:
    module: str        # 契约中的模块名
    doc_type: str      # exercise / muscle / error（写入 metadata.doc_type）
    subdir: str        # 相对知识库根目录的 Markdown 目录
    label: str         # 拼入 embedding 文本的条目类型标签
    sources_file: str  # 该模块的 SOURCES.md（相对知识库根目录）


MODULE_SPECS: Dict[str, ModuleSpec] = {
    MODULE_STANDARD_ACTION: ModuleSpec(
        MODULE_STANDARD_ACTION, "exercise", "exercises", "动作", "SOURCES.md"
    ),
    MODULE_MUSCLE_ACTIVATION: ModuleSpec(
        MODULE_MUSCLE_ACTIVATION, "muscle", "muscle-activation/entries",
        "肌肉发力", "muscle-activation/SOURCES.md",
    ),
    MODULE_ERROR_HARM: ModuleSpec(
        MODULE_ERROR_HARM, "error", "error-posture/entries", "错误姿势", "error-posture/SOURCES.md"
    ),
}

# frontmatter 中拼入 embedding 文本的属性字段（键 → 中文标签）
SUMMARY_LABELS: Dict[str, str] = {
    "category": "分类",
    "movement_pattern": "动作模式",
    "difficulty": "难度",
    "equipment": "器械",
    "primary_muscles": "主要肌群",
    "secondary_muscles": "协同肌群",
    "target_muscle": "目标肌肉",
    "related_muscles": "相关肌肉",
    "body_region": "部位",
    "common_in": "常见于",
    "risk_level": "风险",
    "impact_level": "冲击",
    "related_patterns": "相关动作模式",
    "related_exercises": "关联动作",
}

# 不作为独立 chunk 入库的章节（出处已写入 metadata.source / source_ids）
SKIP_SECTIONS = {"知识出处"}

# 默认值
DEFAULT_COLLECTION = "knowledge_vectors"
DEFAULT_TOP_K = 5
DEFAULT_THRESHOLD = 0.6
OVERFETCH_FACTOR = 4          # 候选数 = top_k × 4，给重排序留余量
ALIAS_BOOST = 0.1              # 查询命中条目名称/别名时的加权
EXERCISE_BOOST = 0.15          # 查询指定 exercise_id 且条目关联该动作时的加权
RELAX_STEP = 0.1               # 阈值放宽步长（0.6 → 0.5，结果标记 relaxed=True）
MIN_ALIAS_LEN = 2              # 别名至少 2 个字符才参与命中判断

RETRYABLE_STATUS = {429, 500, 502, 503, 504}


# ============================================================
# 异常
# ============================================================
class RAGError(RuntimeError):
    """RAG 模块异常基类。"""


class EmbeddingError(RAGError):
    """Embedding 服务调用失败（鉴权、参数、网络、限流）。"""


class RAGUnavailableError(RAGError):
    """向量库不可达（连接失败）。调用方应降级为通用回答（PRD FR-11）。"""


class RAGConfigError(RAGError):
    """Embedding 模型/维度与已建索引不一致或配置错误，需重新初始化。"""


# ============================================================
# 知识条目解析：frontmatter + H2 切块
# ============================================================
_FRONTMATTER_RE = re.compile(r"\A---\s*\n(.*?\n?)---\s*\n?", re.S)
_H2_RE = re.compile(r"^##[ \t]+(.+?)[ \t]*$", re.M)
_IMAGE_LINE_RE = re.compile(r"^\s*!\[[^\]]*\]\([^)]*\)\s*$", re.M)
_BLANK_LINES_RE = re.compile(r"\n{3,}")
_SOURCE_HEADING_RE = re.compile(r"^##[ \t]+(S\d+)[ \t]*(?:—|-|–|:)+[ \t]*(.+?)\s*$", re.M)


@dataclass
class RawChunk:
    """尚未向量化的知识片段。"""

    chunk_id: str
    module: str
    exercise_id: str
    exercise_name: str
    section: str
    section_index: int
    content: str           # 原始 Markdown（检索后返回给 LLM / 前端）
    text: str              # 送入 Embedding 的文本（带名称/别名/属性前缀）
    source_ids: str
    source: str
    metadata: Dict[str, Any] = field(default_factory=dict)


def parse_frontmatter(text: str) -> Tuple[Dict[str, Any], str]:
    """拆分 YAML frontmatter 与正文。没有 frontmatter 时返回 ({}, text)。"""
    match = _FRONTMATTER_RE.match(text)
    if not match:
        return {}, text
    try:
        meta = yaml.safe_load(match.group(1)) or {}
    except yaml.YAMLError as exc:
        logger.warning("frontmatter 解析失败，按空处理：%s", exc)
        meta = {}
    if not isinstance(meta, dict):
        meta = {}
    return meta, text[match.end():]


def split_h2_sections(body: str) -> List[Tuple[str, str]]:
    """按 H2 标题切分正文；H3（如“起始位”）保留在父段落内。返回 [(标题, 内容), ...]。"""
    matches = list(_H2_RE.finditer(body))
    sections: List[Tuple[str, str]] = []
    for i, match in enumerate(matches):
        end = matches[i + 1].start() if i + 1 < len(matches) else len(body)
        sections.append((match.group(1).strip(), body[match.end():end].strip()))
    return sections


def _clean_markdown(text: str) -> str:
    """去掉图片行（SVG 不参与向量检索），压缩多余空行。"""
    text = _IMAGE_LINE_RE.sub("", text)
    return _BLANK_LINES_RE.sub("\n\n", text).strip()


def _join(value: Any) -> str:
    """列表 → 逗号字符串；标量 → 字符串。Chroma metadata 只接受标量。"""
    if value is None:
        return ""
    if isinstance(value, (list, tuple)):
        return ",".join(str(v).strip() for v in value if v is not None and str(v).strip())
    return str(value).strip()


def _to_scalar(value: Any) -> Optional[Any]:
    if value is None or value == "" or value == []:
        return None
    if isinstance(value, (list, tuple)):
        return _join(value) or None
    if isinstance(value, (bool, int, float)):
        return value
    return str(value).strip() or None


def parse_sources(text: str) -> Dict[str, str]:
    """解析 SOURCES.md 中 “## S1 — 名称” 形式的来源编号映射。"""
    return {sid: name.strip() for sid, name in _SOURCE_HEADING_RE.findall(text)}


def _relative_image_path(file_rel: str, image: Any) -> str:
    """frontmatter 的 image 相对 Markdown 文件；转换为相对知识库根目录的路径。"""
    if not image:
        return ""
    return posixpath.normpath(posixpath.join(posixpath.dirname(file_rel), str(image).strip()))


def _build_summary_line(meta: Dict[str, Any]) -> str:
    parts = []
    for key, label in SUMMARY_LABELS.items():
        value = _join(meta.get(key))
        if value:
            parts.append(f"{label}={value}")
    return "；".join(parts)


def _build_chunk_text(spec: ModuleSpec, meta: Dict[str, Any], section: str, content: str) -> str:
    """按知识库 README §4.1 的建议拼装 embedding 文本。"""
    name = str(meta.get("name", "")).strip()
    aliases = _join(meta.get("aliases"))
    lines = [f"{spec.label}：{name}" + (f"（别名：{aliases}）" if aliases else "")]
    summary = _build_summary_line(meta)
    if summary:
        lines.append(f"属性：{summary}")
    lines.append(f"章节：{section}")
    lines.append("")
    lines.append(content)
    return "\n".join(lines)


def _resolve_source(source_ids: Any, sources: Dict[str, str]) -> str:
    ids = [s.strip() for s in _join(source_ids).split(",") if s.strip()]
    return "; ".join(f"{sid} {sources[sid]}" if sid in sources else sid for sid in ids)


def _chunk_metadata(
    chunk: RawChunk, spec: ModuleSpec, meta: Dict[str, Any], file_rel: str
) -> Dict[str, Any]:
    """Chroma metadata：全部为标量，数组字段用逗号拼接。"""
    data: Dict[str, Any] = {
        "chunk_id": chunk.chunk_id,
        "module": chunk.module,
        "doc_type": spec.doc_type,
        "exercise_id": chunk.exercise_id,
        "name": chunk.exercise_name,
        "aliases": _join(meta.get("aliases")),
        "slug": str(meta.get("slug", "")).strip(),
        "section": chunk.section,
        "section_index": chunk.section_index,
        "source_ids": chunk.source_ids,
        "source": chunk.source,
        "file": file_rel,
        "image": _relative_image_path(file_rel, meta.get("image")),
        "image_alt": str(meta.get("image_alt", "")).strip(),
        "version": str(meta.get("version", "")).strip(),
        "last_reviewed": str(meta.get("last_reviewed", "")).strip(),
    }
    for key, value in meta.items():
        if key in data or key in ("id", "name", "aliases", "image", "image_alt", "source_ids"):
            continue
        scalar = _to_scalar(value)
        if scalar is not None:
            data[key] = scalar
    return {k: v for k, v in data.items() if v not in (None, "")}


def load_knowledge_chunks(
    base_path: str | Path, modules: Optional[Sequence[str]] = None
) -> List[RawChunk]:
    """
    读取 FitPulse-KnowledgeBase/ 下全部条目并切块。

    Args:
        base_path: 知识库根目录（含 manifest.json、exercises/、error-posture/、muscle-activation/）
        modules:   只加载指定模块；默认三个模块全量

    Returns:
        RawChunk 列表；chunk_id 形如 "EX-001#06"（条目 id + H2 序号），可重复执行 upsert。
    """
    root = Path(base_path)
    if not root.exists():
        raise RAGConfigError(f"知识库目录不存在：{root}")

    chunks: List[RawChunk] = []
    for module in modules or KB_MODULES:
        spec = MODULE_SPECS.get(module)
        if spec is None:
            raise RAGConfigError(f"未知知识模块：{module}，可选 {list(MODULE_SPECS)}")

        sources_path = root / spec.sources_file
        sources = parse_sources(sources_path.read_text(encoding="utf-8")) if sources_path.exists() else {}

        entry_dir = root / spec.subdir
        if not entry_dir.exists():
            logger.warning("知识库子目录不存在，跳过模块 %s：%s", module, entry_dir)
            continue

        for md_path in sorted(entry_dir.glob("*.md")):
            if md_path.name.upper().startswith(("README", "SOURCES", "TEMPLATE")):
                continue
            meta, body = parse_frontmatter(md_path.read_text(encoding="utf-8"))
            entry_id = str(meta.get("id", "")).strip()
            name = str(meta.get("name", "")).strip()
            if not entry_id or not name:
                logger.warning("条目缺少 id/name，已跳过：%s", md_path)
                continue

            file_rel = md_path.relative_to(root).as_posix()
            for idx, (title, content) in enumerate(split_h2_sections(body)):
                if title in SKIP_SECTIONS:
                    continue
                cleaned = _clean_markdown(content)
                if not cleaned:
                    continue
                chunk = RawChunk(
                    chunk_id=f"{entry_id}#{idx:02d}",
                    module=module,
                    exercise_id=entry_id,
                    exercise_name=name,
                    section=title,
                    section_index=idx,
                    content=cleaned,
                    text=_build_chunk_text(spec, meta, title, cleaned),
                    source_ids=_join(meta.get("source_ids")),
                    source=_resolve_source(meta.get("source_ids"), sources),
                )
                chunk.metadata = _chunk_metadata(chunk, spec, meta, file_rel)
                chunks.append(chunk)

    return chunks


def compute_kb_version(chunks: Iterable[RawChunk]) -> str:
    """对全部 chunk 的 id + 内容做哈希，得到知识库版本号（供缓存失效判断）。"""
    digest = hashlib.sha1()
    for chunk in chunks:
        digest.update(chunk.chunk_id.encode("utf-8"))
        digest.update(chunk.text.encode("utf-8"))
    return digest.hexdigest()[:12]


# ============================================================
# Embedding
# ============================================================
class EmbeddingProvider:
    """Embedding 提供方接口：输入文本列表，返回等长的 L2 归一化向量列表。"""

    name: str = ""
    dimension: Optional[int] = None

    def embed(self, texts: Sequence[str]) -> List[List[float]]:
        raise NotImplementedError


class OpenAICompatibleEmbedding(EmbeddingProvider):
    """
    OpenAI 兼容的 /embeddings 接口（OpenAI / 硅基流动 / 智谱 / 各类中转站均可）。
    维度在首次调用后自动探测，不写死 1536。
    """

    def __init__(
        self,
        api_base: str,
        api_key: str,
        model: str,
        batch_size: int = 32,
        timeout: float = 60.0,
        max_retries: int = 3,
    ):
        self.api_base = api_base.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.batch_size = max(1, int(batch_size))
        self.timeout = timeout
        self.max_retries = max(0, int(max_retries))
        self.dimension: Optional[int] = None
        self.name = f"openai:{model}"
        self._client: Optional[httpx.Client] = None  # 可注入（测试 / 复用连接池）

    def _parse(self, data: Dict[str, Any], expected: int) -> List[List[float]]:
        items = data.get("data") or []
        if len(items) != expected:
            raise EmbeddingError(f"Embedding 返回数量不匹配：期望 {expected}，实际 {len(items)}")
        items = sorted(items, key=lambda d: int(d.get("index", 0)))
        vectors = [[float(x) for x in item["embedding"]] for item in items]
        dim = len(vectors[0])
        if any(len(v) != dim for v in vectors):
            raise EmbeddingError("Embedding 返回的向量维度不一致")
        if self.dimension is None:
            self.dimension = dim
        elif self.dimension != dim:
            raise EmbeddingError(f"Embedding 维度变化：{self.dimension} → {dim}，请重建索引")
        return vectors

    def _post(self, client: httpx.Client, batch: List[str]) -> List[List[float]]:
        payload = {"model": self.model, "input": batch}
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        last_error = ""
        for attempt in range(self.max_retries + 1):
            try:
                resp = client.post(f"{self.api_base}/embeddings", json=payload, headers=headers)
            except httpx.HTTPError as exc:
                last_error = f"网络错误：{exc.__class__.__name__}: {exc}"
                resp = None
            if resp is not None:
                if resp.status_code == 200:
                    return self._parse(resp.json(), len(batch))
                last_error = f"HTTP {resp.status_code}：{resp.text[:300]}"
                if resp.status_code not in RETRYABLE_STATUS:
                    break
            if attempt < self.max_retries:
                time.sleep(min(2 ** attempt, 8))
        hint = "（请检查 EMBEDDING_API_KEY / EMBEDDING_API_BASE）" if "401" in last_error or "403" in last_error else ""
        raise EmbeddingError(f"Embedding 调用失败（model={self.model}）：{last_error}{hint}")

    def embed(self, texts: Sequence[str]) -> List[List[float]]:
        if not texts:
            return []
        vectors: List[List[float]] = []
        with contextlib.ExitStack() as stack:
            client = self._client or stack.enter_context(httpx.Client(timeout=self.timeout))
            for start in range(0, len(texts), self.batch_size):
                batch = [t if t and t.strip() else " " for t in texts[start:start + self.batch_size]]
                vectors.extend(self._post(client, batch))
        return vectors


class CharNgramHashEmbedding(EmbeddingProvider):
    """
    离线兜底：字符 n-gram 哈希向量（确定性、无需联网、无需模型文件）。
    仅用于本地冒烟 / CI / 无 Key 演示，语义能力有限，生产请使用 OpenAICompatibleEmbedding。
    """

    def __init__(self, dimension: int = 384, ngram: int = 3):
        self.dimension = int(dimension)
        self.ngram = max(1, int(ngram))
        self.name = f"hash:charngram-{self.dimension}"

    @staticmethod
    def _normalize(text: str) -> str:
        return re.sub(r"\s+", "", unicodedata.normalize("NFKC", text).lower())

    def _vector(self, text: str) -> List[float]:
        vec = [0.0] * self.dimension
        for n in range(1, self.ngram + 1):
            for i in range(len(text) - n + 1):
                h = zlib.crc32(text[i:i + n].encode("utf-8"))
                vec[h % self.dimension] += 1.0 if (h >> 16) & 1 else -1.0
        norm = math.sqrt(sum(x * x for x in vec))
        return [x / norm for x in vec] if norm > 0 else vec

    def embed(self, texts: Sequence[str]) -> List[List[float]]:
        return [self._vector(self._normalize(t)) for t in texts]


def create_embedding_provider(cfg: Any = settings) -> EmbeddingProvider:
    """按配置创建 Embedding 提供方。EMBEDDING_PROVIDER = openai（默认）| hash。"""
    provider = (getattr(cfg, "EMBEDDING_PROVIDER", "openai") or "openai").lower()
    if provider == "hash":
        return CharNgramHashEmbedding()
    if provider in ("openai", "openai_compatible", "api"):
        api_key = getattr(cfg, "EMBEDDING_API_KEY", "") or getattr(cfg, "ANTHROPIC_API_KEY", "")
        return OpenAICompatibleEmbedding(
            api_base=getattr(cfg, "EMBEDDING_API_BASE", "https://api.openai.com/v1"),
            api_key=api_key,
            model=getattr(cfg, "EMBEDDING_MODEL", "text-embedding-3-small"),
            batch_size=getattr(cfg, "EMBEDDING_BATCH_SIZE", 32),
        )
    raise RAGConfigError(f"未知的 EMBEDDING_PROVIDER：{provider}（可选 openai / hash）")


# ============================================================
# 向量存储
# ============================================================
def _match_where(meta: Dict[str, Any], where: Optional[Dict[str, Any]]) -> bool:
    if not where:
        return True
    if "$or" in where:
        return any(_match_where(meta, sub) for sub in where["$or"])
    if "$and" in where:
        return all(_match_where(meta, sub) for sub in where["$and"])
    return all(meta.get(k) == v for k, v in where.items())


class InMemoryVectorStore:
    """纯 Python 内存向量库（cosine）。接口与 ChromaStore 一致，用于单元测试与离线演示（RAG_STORE=memory）。"""

    def __init__(self, collection_name: str = DEFAULT_COLLECTION):
        self.name = collection_name
        self.metadata: Dict[str, Any] = {}
        self._items: Dict[str, Tuple[List[float], Dict[str, Any], str]] = {}

    def count(self) -> int:
        return len(self._items)

    def describe(self) -> Dict[str, Any]:
        return dict(self.metadata)

    def ensure_collection(self, metadata: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        if metadata:
            self.metadata.update(metadata)
        return self.describe()

    def upsert(
        self,
        ids: Sequence[str],
        embeddings: Sequence[Sequence[float]],
        metadatas: Sequence[Dict[str, Any]],
        documents: Sequence[str],
    ) -> None:
        for cid, emb, meta, doc in zip(ids, embeddings, metadatas, documents):
            self._items[cid] = (list(emb), dict(meta), doc)

    def query(
        self, embedding: Sequence[float], n_results: int, where: Optional[Dict[str, Any]] = None
    ) -> Dict[str, List[List[Any]]]:
        scored = []
        for cid, (emb, meta, doc) in self._items.items():
            if _match_where(meta, where):
                scored.append((1.0 - sum(a * b for a, b in zip(emb, embedding)), cid, meta, doc))
        scored.sort(key=lambda item: item[0])
        top = scored[: max(1, n_results)]
        return {
            "ids": [item[1] for item in top],
            "metadatas": [item[2] for item in top],
            "documents": [item[3] for item in top],
            "distances": [item[0] for item in top],
        }

    def get(
        self,
        ids: Optional[Sequence[str]] = None,
        where: Optional[Dict[str, Any]] = None,
        limit: Optional[int] = None,
    ) -> Dict[str, List[Any]]:
        if ids:
            keys = [k for k in ids if k in self._items]  # 与 Chroma 一致：忽略不存在的 id
        else:
            keys = [k for k, (_, m, _) in self._items.items() if _match_where(m, where)]
        if limit:
            keys = keys[:limit]
        return {
            "ids": keys,
            "metadatas": [self._items[k][1] for k in keys],
            "documents": [self._items[k][2] for k in keys],
        }

    def delete(self, ids: Optional[Sequence[str]] = None, where: Optional[Dict[str, Any]] = None) -> None:
        keys = set(ids or [])
        if where is not None:
            keys.update(k for k, (_, m, _) in self._items.items() if _match_where(m, where))
        for k in keys:
            self._items.pop(k, None)

    def drop(self) -> None:
        self._items.clear()
        self.metadata = {}


class ChromaStore:
    """Chroma 向量库封装。chromadb 懒加载；不设置默认 embedding function（向量全部由本模块计算后写入）。"""

    def __init__(
        self,
        collection_name: str = DEFAULT_COLLECTION,
        host: str = "localhost",
        port: int = 8000,
        ssl: bool = False,
        auth_token: str = "",
        persist_dir: str = "",
    ):
        self.name = collection_name
        self.host = host
        self.port = int(port)
        self.ssl = bool(ssl)
        self.auth_token = auth_token
        self.persist_dir = persist_dir
        self._client: Any = None
        self._collection: Any = None

    # --- 连接 ---
    def _connect(self) -> Any:
        if self._client is None:
            try:
                import chromadb  # 延迟导入：单元测试 / 离线环境无需安装
            except ImportError as exc:
                raise RAGUnavailableError("未安装 chromadb，请 pip install -r backend/requirements.txt") from exc
            try:
                if self.persist_dir:
                    self._client = chromadb.PersistentClient(path=self.persist_dir)
                else:
                    headers = {"Authorization": f"Bearer {self.auth_token}"} if self.auth_token else None
                    self._client = chromadb.HttpClient(
                        host=self.host, port=self.port, ssl=self.ssl, headers=headers
                    )
            except Exception as exc:
                raise RAGUnavailableError(f"无法连接 Chroma（{self.host}:{self.port}）：{exc}") from exc
        return self._client

    @staticmethod
    def _wrap(exc: Exception) -> RAGError:
        msg = str(exc).lower()
        if "dimension" in msg or "embedding size" in msg:
            return RAGConfigError(
                "查询向量与索引维度不一致：Embedding 模型已变化，请执行 "
                "python scripts/init_knowledge_base.py --reset 重建索引"
            )
        return RAGUnavailableError(f"Chroma 操作失败：{exc}")

    def _col(self) -> Any:
        if self._collection is None:
            client = self._connect()
            try:
                self._collection = client.get_or_create_collection(
                    name=self.name,
                    metadata={"hnsw:space": "cosine"},
                    embedding_function=None,
                )
            except Exception as exc:
                raise self._wrap(exc) from exc
        return self._collection

    def _delete_collection(self) -> None:
        try:
            self._connect().delete_collection(self.name)
        except Exception as exc:
            if "does not exist" not in str(exc).lower() and "not found" not in str(exc).lower():
                raise self._wrap(exc) from exc
        self._collection = None

    # --- 基本操作 ---
    def describe(self) -> Dict[str, Any]:
        try:
            return dict(self._col().metadata or {})
        except RAGError:
            raise
        except Exception as exc:
            raise self._wrap(exc) from exc

    def count(self) -> int:
        try:
            return int(self._col().count())
        except RAGError:
            raise
        except Exception as exc:
            raise self._wrap(exc) from exc

    def ensure_collection(self, metadata: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """保证 collection 存在；不存在时带 metadata 创建（已存在则 metadata 不变）。"""
        if self._collection is None:
            client = self._connect()
            try:
                self._collection = client.get_or_create_collection(
                    name=self.name,
                    metadata={"hnsw:space": "cosine", **(metadata or {})},
                    embedding_function=None,
                )
            except Exception as exc:
                raise self._wrap(exc) from exc
        return self.describe()

    def upsert(
        self,
        ids: Sequence[str],
        embeddings: Sequence[Sequence[float]],
        metadatas: Sequence[Dict[str, Any]],
        documents: Sequence[str],
    ) -> None:
        try:
            self._col().upsert(
                ids=list(ids),
                embeddings=[list(e) for e in embeddings],
                metadatas=[dict(m) for m in metadatas],
                documents=list(documents),
            )
        except RAGError:
            raise
        except Exception as exc:
            raise self._wrap(exc) from exc

    def query(
        self, embedding: Sequence[float], n_results: int, where: Optional[Dict[str, Any]] = None
    ) -> Dict[str, List[List[Any]]]:
        try:
            res = self._col().query(
                query_embeddings=[list(embedding)],
                n_results=max(1, n_results),
                where=where,
                include=["metadatas", "documents", "distances"],
            )
        except RAGError:
            raise
        except Exception as exc:
            raise self._wrap(exc) from exc
        return {
            "ids": list(res["ids"][0]),
            "metadatas": list(res["metadatas"][0]),
            "documents": list(res["documents"][0]),
            "distances": list(res["distances"][0]),
        }

    def get(
        self,
        ids: Optional[Sequence[str]] = None,
        where: Optional[Dict[str, Any]] = None,
        limit: Optional[int] = None,
    ) -> Dict[str, List[Any]]:
        try:
            res = self._col().get(
                ids=list(ids) if ids else None, where=where, limit=limit, include=["metadatas", "documents"]
            )
        except RAGError:
            raise
        except Exception as exc:
            raise self._wrap(exc) from exc
        return {
            "ids": list(res.get("ids") or []),
            "metadatas": list(res.get("metadatas") or []),
            "documents": list(res.get("documents") or []),
        }

    def delete(self, ids: Optional[Sequence[str]] = None, where: Optional[Dict[str, Any]] = None) -> None:
        try:
            self._col().delete(ids=list(ids) if ids else None, where=where)
        except RAGError:
            raise
        except Exception as exc:
            raise self._wrap(exc) from exc

    def drop(self) -> None:
        self._delete_collection()


def create_vector_store(cfg: Any = settings) -> Any:
    """
    按配置创建向量库：
      - RAG_STORE = memory            → 进程内存库（仅单元测试 / CI）
      - CHROMA_PERSIST_DIR 非空       → 本地文件型 Chroma（无需起服务，适合本机开发）
      - 否则                          → HttpClient(CHROMA_HOST:CHROMA_PORT)，Docker Compose 内为 chroma:8000
    """
    collection = getattr(cfg, "RAG_COLLECTION", DEFAULT_COLLECTION) or DEFAULT_COLLECTION
    if (getattr(cfg, "RAG_STORE", "") or "").lower() == "memory":
        return InMemoryVectorStore(collection)
    return ChromaStore(
        collection_name=collection,
        host=getattr(cfg, "CHROMA_HOST", "localhost"),
        port=getattr(cfg, "CHROMA_PORT", 8000),
        ssl=bool(getattr(cfg, "CHROMA_SSL", False)),
        auth_token=getattr(cfg, "CHROMA_AUTH_TOKEN", "") or "",
        persist_dir=getattr(cfg, "CHROMA_PERSIST_DIR", "") or "",
    )


# ============================================================
# RAG Service
# ============================================================
@dataclass
class IndexReport:
    """index_knowledge_base 的执行结果。"""

    collection: str
    embedding: str
    dimension: Optional[int]
    kb_version: str
    docs: int
    chunks: int
    per_module: Dict[str, int] = field(default_factory=dict)
    reset: bool = False
    elapsed_seconds: float = 0.0

    def as_dict(self) -> Dict[str, Any]:
        return {
            "collection": self.collection,
            "embedding": self.embedding,
            "dimension": self.dimension,
            "kb_version": self.kb_version,
            "docs": self.docs,
            "chunks": self.chunks,
            "per_module": dict(self.per_module),
            "reset": self.reset,
            "elapsed_seconds": round(self.elapsed_seconds, 2),
        }


def _normalize_query(text: str) -> str:
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", text).lower())


class RAGService:
    """
    Retrieval-Augmented Generation pipeline.

    Flow（与系统设计说明书 §3.2.3 一致）:
        1. Embed query → Chroma（向量由 EmbeddingProvider 计算，维度随模型自动探测）
        2. Retrieve top-(k×4) chunks（按 module 过滤）
        3. Rerank：名称/别名精确命中加权 + exercise_id 关联加权；阈值 0.6 过滤，
           不足时放宽到 0.5 并标记 relaxed=True
        4. Return top-k with source citations（chunk_id / module / exercise_id / content / source / score）
    """

    def __init__(
        self,
        embedding: Optional[EmbeddingProvider] = None,
        store: Any = None,
        cfg: Any = settings,
    ):
        self.cfg = cfg
        self.chroma_host = getattr(cfg, "CHROMA_HOST", "localhost")
        self.chroma_port = int(getattr(cfg, "CHROMA_PORT", 8000))
        self.collection_name = getattr(cfg, "RAG_COLLECTION", DEFAULT_COLLECTION) or DEFAULT_COLLECTION
        self._embedding = embedding
        self._store = store

    # --- 懒加载 ---
    @property
    def embedding(self) -> EmbeddingProvider:
        if self._embedding is None:
            self._embedding = create_embedding_provider(self.cfg)
        return self._embedding

    @property
    def store(self) -> Any:
        if self._store is None:
            self._store = create_vector_store(self.cfg)
        return self._store

    # --- 工具方法 ---
    @staticmethod
    def _module_list(module: Optional[Any], modules: Optional[Sequence[str]]) -> Optional[List[str]]:
        result: List[str] = []
        if module:
            result.extend([module] if isinstance(module, str) else list(module))
        if modules:
            result.extend(modules)
        result = list(dict.fromkeys(result))
        for m in result:
            if m not in MODULE_SPECS:
                raise RAGConfigError(f"未知知识模块：{m}，可选 {list(MODULE_SPECS)}")
        return result or None

    @staticmethod
    def _build_where(module_list: Optional[List[str]]) -> Optional[Dict[str, Any]]:
        if not module_list:
            return None
        if len(module_list) == 1:
            return {"module": module_list[0]}
        return {"$or": [{"module": m} for m in module_list]}

    def _ensure_identity(self, provider_name: str, dimension: Optional[int] = None) -> None:
        """当前 Embedding 必须与建索引时使用的模型/维度一致，否则检索结果不可信。"""
        info = self.store.describe()
        stored_model = info.get("embedding_model")
        stored_dim = info.get("embedding_dim")
        reset_hint = "请执行 python scripts/init_knowledge_base.py --reset 重建索引"
        if stored_model and stored_model != provider_name:
            raise RAGConfigError(f"索引使用的 Embedding 模型为 {stored_model}，当前为 {provider_name}；{reset_hint}")
        if stored_dim and dimension is not None and int(stored_dim) != dimension:
            raise RAGConfigError(f"索引向量维度为 {stored_dim}，当前模型输出 {dimension} 维；{reset_hint}")

    def _embed_query(self, query: str) -> List[float]:
        try:
            vectors = self.embedding.embed([query])
        except RAGError:
            raise
        except Exception as exc:
            raise EmbeddingError(f"查询向量化失败：{exc}") from exc
        if not vectors:
            raise EmbeddingError("查询向量化返回空结果")
        return vectors[0]

    # --- 检索 ---
    def search(
        self,
        query: str,
        module: Optional[Any] = None,
        top_k: int = DEFAULT_TOP_K,
        threshold: float = DEFAULT_THRESHOLD,
        exercise_id: Optional[str] = None,
        modules: Optional[Sequence[str]] = None,
        max_per_doc: Optional[int] = None,
        relax: bool = True,
    ) -> List[Dict[str, Any]]:
        """
        Search knowledge base.

        Args:
            query:       自然语言查询
            module:      模块过滤：standard_action / muscle_activation / error_harm，可为列表
            top_k:       最终返回数量（默认 5）
            threshold:   相似度阈值（默认 0.6）；relax=True 时不足则放宽 0.1 并标记 relaxed
            exercise_id: 可选，优先返回该动作（EX-xxx）或与之关联的条目
            modules:     module 的别名，二者可混用
            max_per_doc:  每个条目最多返回的片段数（None 不限制）
            relax:       是否允许阈值放宽

        Returns:
            List[Dict]，按 rank_score 降序，每项含 chunk_id / module / exercise_id / content / source / score。

        Raises:
            RAGUnavailableError: Chroma 不可达（调用方应降级为通用回答）
            RAGConfigError:      Embedding 模型/维度与索引不一致
            EmbeddingError:      Embedding 调用失败
        """
        query = (query or "").strip()
        if not query:
            return []
        top_k = max(1, int(top_k))
        where = self._build_where(self._module_list(module, modules))

        self._ensure_identity(self.embedding.name, self.embedding.dimension)
        query_vector = self._embed_query(query)
        self._ensure_identity(self.embedding.name, len(query_vector))

        try:
            res = self.store.query(query_vector, max(top_k * OVERFETCH_FACTOR, 10), where)
        except RAGError:
            raise
        except Exception as exc:
            raise RAGUnavailableError(f"向量检索失败：{exc}") from exc

        ids, metas, docs, dists = res["ids"], res["metadatas"], res["documents"], res["distances"]
        candidates: List[Dict[str, Any]] = []
        for cid, meta, doc, dist in zip(ids, metas, docs, dists):
            meta = meta or {}
            score = 1.0 - float(dist)
            candidates.append({
                "chunk_id": cid,
                "module": meta.get("module", ""),
                "exercise_id": meta.get("exercise_id", ""),
                "exercise_name": meta.get("name", ""),
                "section": meta.get("section", ""),
                "content": doc or "",
                "source": meta.get("source", ""),
                "source_ids": meta.get("source_ids", ""),
                "score": round(score, 4),
                "rank_score": score,
                "matched_term": "",
                "relaxed": False,
                "metadata": meta,
            })

        ranked = self._rerank(query, candidates, exercise_id)
        kept = [c for c in ranked if c["rank_score"] >= threshold]
        if not kept and relax and ranked:
            kept = [c for c in ranked if c["rank_score"] >= threshold - RELAX_STEP]
            for c in kept:
                c["relaxed"] = True

        if max_per_doc:
            limited: List[Dict[str, Any]] = []
            seen: Dict[str, int] = {}
            for c in kept:
                key = c["exercise_id"]
                if seen.get(key, 0) < max_per_doc:
                    seen[key] = seen.get(key, 0) + 1
                    limited.append(c)
            kept = limited

        for c in kept[:top_k]:
            c["rank_score"] = round(c["rank_score"], 4)
        return kept[:top_k]

    def _rerank(
        self, query: str, candidates: List[Dict[str, Any]], exercise_id: Optional[str]
    ) -> List[Dict[str, Any]]:
        """
        重排序（Reranker）：
          - 名称/别名在查询中精确出现 → +ALIAS_BOOST（取最长命中词）
          - 查询指定 exercise_id 且条目为该动作或与其关联 → +EXERCISE_BOOST
        score 保持为纯余弦相似度，rank_score 为加权后的排序依据（阈值对 rank_score 生效）。
        """
        q = _normalize_query(query)
        ex = (exercise_id or "").strip()
        for c in candidates:
            boost = 0.0
            meta = c["metadata"]
            terms = [str(meta.get("name", ""))] + [a for a in str(meta.get("aliases", "")).split(",") if a]
            hit = ""
            for term in terms:
                t = _normalize_query(term)
                if len(t) >= MIN_ALIAS_LEN and t in q and len(t) > len(hit):
                    hit = t
            if hit:
                boost += ALIAS_BOOST
                c["matched_term"] = hit
            if ex and (
                meta.get("exercise_id") == ex
                or ex in [x.strip() for x in str(meta.get("related_exercises", "")).split(",")]
            ):
                boost += EXERCISE_BOOST
            c["rank_score"] = c["score"] + boost
        return sorted(candidates, key=lambda c: (-c["rank_score"], -c["score"], c["chunk_id"]))

    # --- 契约别名：rag_search(query, top_k=5, filters={module, exercise_id}, min_score=0.6) ---
    def rag_search(
        self,
        query: str,
        top_k: int = DEFAULT_TOP_K,
        filters: Optional[Dict[str, Any]] = None,
        min_score: float = DEFAULT_THRESHOLD,
        relax: bool = True,
    ) -> List[Dict[str, Any]]:
        """编排层内部服务契约（§4.5 / §6.1）。filters = {"module": str|[str], "exercise_id": str}"""
        filters = filters or {}
        return self.search(
            query,
            module=filters.get("module"),
            top_k=top_k,
            threshold=min_score,
            exercise_id=filters.get("exercise_id"),
            relax=relax,
        )

    async def asearch(self, query: str, **kwargs: Any) -> List[Dict[str, Any]]:
        """search 的异步封装；FastAPI 异步路由内请用此方法，避免阻塞事件循环。"""
        return await asyncio.to_thread(self.search, query, **kwargs)

    def search_multi(
        self, queries: Sequence[Tuple[str, Optional[Sequence[str]]]], top_k: int = DEFAULT_TOP_K, **kwargs: Any
    ) -> List[List[Dict[str, Any]]]:
        """
        多路检索（如纠错场景：standard_action + error_harm 双路）。
        queries = [(query, modules), ...]，返回与之一一对应的结果列表。
        """
        return [self.search(q, module=m, top_k=top_k, **kwargs) for q, m in queries]

    # --- 结果加工 ---
    @staticmethod
    def format_context(
        chunks: Sequence[Dict[str, Any]], max_chars: int = 4000, with_source: bool = True
    ) -> str:
        """把检索片段拼成可直接注入 LLM 上下文的文本（带编号与出处），超出 max_chars 截断。"""
        parts: List[str] = []
        used = 0
        for i, c in enumerate(chunks, 1):
            head = f"[{i}] {c.get('exercise_name', '')}"
            if c.get("section"):
                head += f" · {c['section']}"
            if with_source and c.get("source_ids"):
                head += f"（出处：{c['source_ids']}）"
            block = f"{head}\n{c.get('content', '')}".strip()
            if used + len(block) > max_chars and parts:
                break
            parts.append(block)
            used += len(block)
        return "\n\n".join(parts)

    def _result_from_record(self, cid: str, meta: Dict[str, Any], doc: str) -> Dict[str, Any]:
        meta = meta or {}
        return {
            "chunk_id": cid,
            "module": meta.get("module", ""),
            "exercise_id": meta.get("exercise_id", ""),
            "exercise_name": meta.get("name", ""),
            "section": meta.get("section", ""),
            "content": doc or "",
            "source": meta.get("source", ""),
            "source_ids": meta.get("source_ids", ""),
            "score": None,
            "rank_score": None,
            "matched_term": "",
            "relaxed": False,
            "metadata": meta,
        }

    def get_chunks(self, chunk_ids: Sequence[str]) -> List[Dict[str, Any]]:
        """按 chunk_id 取片段（纠错报告 references / matched_chunk_ids 溯源）。"""
        ids = [c for c in dict.fromkeys(chunk_ids) if c]
        if not ids:
            return []
        res = self.store.get(ids=ids)
        return [
            self._result_from_record(cid, meta, doc)
            for cid, meta, doc in zip(res["ids"], res["metadatas"], res["documents"])
        ]

    # --- 写入 ---
    def index_knowledge_base(
        self,
        base_path: str | Path,
        modules: Optional[Sequence[str]] = None,
        reset: bool = False,
        batch_size: Optional[int] = None,
    ) -> IndexReport:
        """
        Index all knowledge entries from FitPulse-KnowledgeBase/ into Chroma.
        Called by scripts/init_knowledge_base.py
        """
        started = time.time()
        chunks = load_knowledge_chunks(base_path, modules)
        if not chunks:
            raise RAGConfigError(f"未从 {base_path} 解析到任何知识片段，请检查知识库目录")
        embedding = self.embedding
        store = self.store

        # Embedding 模型/维度与旧索引不一致（或索引为空）→ 重建 collection；
        # 不兼容的向量混在一起会导致检索结果错误。
        info = store.describe()
        old_model = info.get("embedding_model")
        rebuild = reset or store.count() == 0 or bool(old_model and old_model != embedding.name)
        if embedding.dimension is None:
            embedding.embed(["dimension probe"])
        dim = embedding.dimension
        if info.get("embedding_dim") and int(info["embedding_dim"]) != dim:
            rebuild = True
        kb_version = compute_kb_version(chunks)
        if rebuild:
            store.drop()
            store.ensure_collection({
                "embedding_model": embedding.name,
                "embedding_dim": dim,
                "kb_version": kb_version,
                "built_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            })

        batch = max(1, int(batch_size or getattr(self.cfg, "EMBEDDING_BATCH_SIZE", 32) or 32))
        per_module: Dict[str, int] = {}
        for start in range(0, len(chunks), batch):
            part = chunks[start:start + batch]
            vectors = embedding.embed([c.text for c in part])
            store.upsert(
                ids=[c.chunk_id for c in part],
                embeddings=vectors,
                metadatas=[dict(c.metadata, kb_version=kb_version) for c in part],
                documents=[c.content for c in part],
            )
            for c in part:
                per_module[c.module] = per_module.get(c.module, 0) + 1

        return IndexReport(
            collection=self.collection_name,
            embedding=embedding.name,
            dimension=dim,
            kb_version=kb_version,
            docs=len({c.exercise_id for c in chunks}),
            chunks=len(chunks),
            per_module=per_module,
            reset=rebuild,
            elapsed_seconds=time.time() - started,
        )

    def upsert_records(self, records: Sequence[Dict[str, Any]]) -> int:
        """
        后台新增/更新知识条目后向量化（对应 knowledge_chunks 表的一行）。
        record 字段：chunk_id(必填), module(必填), content(必填), title, exercise_id, source, source_ids, tags。
        """
        if not records:
            return 0
        prepared: List[Tuple[str, str, Dict[str, Any], str]] = []
        for r in records:
            cid = str(r.get("chunk_id", "")).strip()
            module = str(r.get("module", "")).strip()
            content = str(r.get("content", "")).strip()
            if not cid or not module or not content:
                raise RAGConfigError(f"知识条目缺少 chunk_id/module/content：{r}")
            spec = MODULE_SPECS.get(module)
            if spec is None:
                raise RAGConfigError(f"未知知识模块：{module}，可选 {list(MODULE_SPECS)}")
            title = str(r.get("title") or r.get("name") or r.get("exercise_id") or cid).strip()
            meta = {
                "chunk_id": cid,
                "module": module,
                "doc_type": spec.doc_type,
                "exercise_id": str(r.get("exercise_id", "")).strip() or cid.split("#")[0],
                "name": title,
                "section": str(r.get("section", "")).strip() or "知识条目",
                "source_ids": str(r.get("source_ids", "")).strip(),
                "source": str(r.get("source", "")).strip(),
                "tags": _join(r.get("tags")),
                "origin": "api",
            }
            meta = {k: v for k, v in meta.items() if v not in (None, "")}
            text = f"{spec.label}：{title}\n章节：{meta.get('section', '')}\n\n{content}"
            prepared.append((cid, text, meta, content))

        self._ensure_identity(self.embedding.name, self.embedding.dimension)
        vectors = self.embedding.embed([p[1] for p in prepared])
        self._ensure_identity(self.embedding.name, len(vectors[0]))
        self.store.ensure_collection({
            "embedding_model": self.embedding.name,
            "embedding_dim": len(vectors[0]),
        })
        self.store.upsert(
            ids=[p[0] for p in prepared],
            embeddings=vectors,
            metadatas=[p[2] for p in prepared],
            documents=[p[3] for p in prepared],
        )
        return len(prepared)

    def delete_chunks(self, chunk_ids: Sequence[str]) -> None:
        self.store.delete(ids=[c for c in dict.fromkeys(chunk_ids) if c])

    def delete_document(self, exercise_id: str, module: Optional[str] = None) -> None:
        where: Dict[str, Any] = (
            {"$and": [{"exercise_id": exercise_id}, {"module": module}]} if module else {"exercise_id": exercise_id}
        )
        self.store.delete(where=where)

    # --- 可观测 ---
    def stats(self) -> Dict[str, Any]:
        """知识库索引概况（片段数 / 条目数 / 各模块数量 / 模型 / 版本）。"""
        res = self.store.get()
        metas = [m or {} for m in res["metadatas"]]
        per_module: Dict[str, int] = {}
        for m in metas:
            per_module[m.get("module", "")] = per_module.get(m.get("module", ""), 0) + 1
        info = self.store.describe()
        return {
            "collection": self.collection_name,
            "chunks": self.store.count(),
            "docs": len({m.get("exercise_id") for m in metas if m.get("exercise_id")}),
            "per_module": per_module,
            "embedding_model": info.get("embedding_model", ""),
            "embedding_dim": info.get("embedding_dim", ""),
            "kb_version": next((m.get("kb_version", "") for m in metas if m.get("kb_version")), ""),
            "current_embedding": self.embedding.name,
        }

    def health(self) -> Dict[str, Any]:
        """供 /health 使用：{"status": "ok"|"error", ...}，不抛异常。"""
        try:
            count = self.store.count()
            kb_version = ""
            if count:
                sample = self.store.get(limit=1)["metadatas"]
                kb_version = str((sample[0] if sample else {}).get("kb_version", ""))
            return {
                "status": "ok",
                "collection": self.collection_name,
                "chunks": count,
                "embedding_model": self.store.describe().get("embedding_model", ""),
                "kb_version": kb_version,
            }
        except RAGError as exc:
            return {"status": "error", "error": str(exc)}
        except Exception as exc:  # pragma: no cover - 防御
            return {"status": "error", "error": f"未知错误：{exc}"}


# Singleton（延迟连接：导入时不访问 Embedding / Chroma）
rag_service = RAGService()
