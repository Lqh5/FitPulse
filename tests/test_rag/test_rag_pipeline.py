"""
RAG 管线单元测试（Issue #6 马锦城 / GitHub #13）

全程离线：使用进程内存向量库（RAG_STORE=memory）+ 哈希向量（EMBEDDING_PROVIDER=hash），
不依赖 Chroma 服务、Embedding API 与 chromadb 安装。
"""
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.services import rag as rag_mod
from app.services.rag import (
    KB_MODULES,
    MODULE_ERROR_HARM,
    MODULE_STANDARD_ACTION,
    CharNgramHashEmbedding,
    ChromaStore,
    EmbeddingError,
    InMemoryVectorStore,
    OpenAICompatibleEmbedding,
    RAGConfigError,
    RAGService,
    RAGUnavailableError,
    compute_kb_version,
    load_knowledge_chunks,
    parse_frontmatter,
    parse_sources,
    split_h2_sections,
)

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
KB_PATH = REPO_ROOT / "FitPulse-KnowledgeBase"


# ---------------------------------------------------------------- helpers
class _Settings:
    """与 app.config.Settings 字段兼容的最小配置对象。"""
    CHROMA_HOST = "localhost"
    CHROMA_PORT = 8000
    CHROMA_SSL = False
    CHROMA_AUTH_TOKEN = ""
    CHROMA_PERSIST_DIR = ""
    RAG_COLLECTION = "knowledge_vectors"
    RAG_STORE = "memory"
    EMBEDDING_PROVIDER = "hash"
    EMBEDDING_BATCH_SIZE = 64


def _service() -> RAGService:
    return RAGService(embedding=CharNgramHashEmbedding(), store=InMemoryVectorStore(), cfg=_Settings)


@pytest.fixture(scope="module")
def chunks():
    return load_knowledge_chunks(KB_PATH)


@pytest.fixture()
def indexed(chunks):
    """每个测试一个全新的内存索引（252 个哈希向量，耗时 < 0.5s）。"""
    return _service(), chunks


# ---------------------------------------------------------------- 解析 / 切块
def test_parse_frontmatter():
    text = '---\nid: "EX-001"\nname: 深蹲\naliases: ["深蹲", "Squat"]\n---\n\n# 标题\n\n正文'
    meta, body = parse_frontmatter(text)
    assert meta["id"] == "EX-001" and meta["aliases"] == ["深蹲", "Squat"]
    assert body.startswith("# 标题")


def test_parse_frontmatter_without_block():
    meta, body = parse_frontmatter("# 没有 frontmatter")
    assert meta == {} and "没有" in body


def test_split_h2_keeps_h3_inside_parent():
    body = "## 一句话要点\n简短\n\n## 标准动作\n### 起始位\nA\n\n### 动作过程\nB\n\n## 呼吸\nC"
    sections = split_h2_sections(body)
    assert [s[0] for s in sections] == ["一句话要点", "标准动作", "呼吸"]
    assert "### 起始位" in sections[1][1] and "### 动作过程" in sections[1][1]


def test_parse_sources():
    text = "## S1 — ACSM 指南\n内容\n## S3 - ACE 动作库\n内容"
    assert parse_sources(text) == {"S1": "ACSM 指南", "S3": "ACE 动作库"}


def test_load_knowledge_chunks(chunks):
    assert len(chunks) == 252, "24 条目 × 固定 H2 章节（扣除“知识出处”）"
    assert len({c.chunk_id for c in chunks}) == len(chunks), "chunk_id 必须唯一（可重复 upsert）"
    assert {c.module for c in chunks} == set(KB_MODULES)
    assert len({c.exercise_id for c in chunks}) == 24
    assert all("知识出处" != c.section for c in chunks)
    # chunk_id = 条目 id + H2 序号
    first = next(c for c in chunks if c.chunk_id == "EX-001#00")
    assert first.exercise_id == "EX-001" and first.section == "一句话要点"
    # 契约要求的出处信息
    assert first.source_ids == "S1,S3,S4,S5"
    assert first.source.startswith("S1 ACSM")
    # embedding 文本带名称/别名前缀
    assert first.text.startswith("动作：自重深蹲（别名：")
    assert "章节：一句话要点" in first.text
    # metadata 全部为标量
    for c in chunks:
        assert all(isinstance(v, (str, int, float, bool)) for v in c.metadata.values())
        assert c.metadata["module"] in KB_MODULES and c.metadata["exercise_id"] == c.exercise_id


def test_image_paths_resolve_to_real_files(chunks):
    images = {c.metadata["image"] for c in chunks}
    assert len(images) == 24
    assert all((KB_PATH / img).exists() for img in images)


def test_module_filter_and_unknown_module():
    only_errors = load_knowledge_chunks(KB_PATH, [MODULE_ERROR_HARM])
    assert only_errors and all(c.module == MODULE_ERROR_HARM for c in only_errors)
    with pytest.raises(RAGConfigError):
        load_knowledge_chunks(KB_PATH, ["not_a_module"])


def test_kb_version_is_stable_and_content_sensitive(chunks):
    assert compute_kb_version(chunks) == compute_kb_version(list(chunks))
    changed = list(chunks)
    changed[0] = rag_mod.RawChunk(**{**changed[0].__dict__, "text": changed[0].text + "x"})
    assert compute_kb_version(changed) != compute_kb_version(chunks)


# ---------------------------------------------------------------- 索引 + 检索
def test_index_knowledge_base(indexed):
    service, chunks = indexed
    report = service.index_knowledge_base(KB_PATH)
    assert report.chunks == len(chunks) == 252
    assert report.docs == 24 and report.dimension == 384
    assert report.per_module == {MODULE_STANDARD_ACTION: 132, "muscle_activation": 66, "error_harm": 54}
    assert report.reset is True, "空库首次建索引应视为重建"
    again = service.index_knowledge_base(KB_PATH)
    assert again.reset is False, "同模型重复建索引不应重建"
    assert service.store.count() == 252, "重复 upsert 不应产生重复片段"
    meta = service.store.describe()
    assert meta["embedding_model"] == "hash:charngram-384" and meta["kb_version"] == report.kb_version


def test_search_returns_contract_fields(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    hits = service.search("深蹲", threshold=0.2)
    assert hits, "有命中"
    for hit in hits:
        for key in ("chunk_id", "module", "exercise_id", "content", "source", "score"):
            assert key in hit, f"契约字段缺失：{key}"
        assert 0.0 <= hit["score"] <= 1.0
        assert hit["module"] in KB_MODULES
    assert hits[0]["exercise_id"] == "EX-001", "别名“深蹲”应把自重深蹲排到最前"
    assert hits[0]["matched_term"] == "深蹲"


def test_search_module_filter(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    hits = service.search("塌腰", module=MODULE_ERROR_HARM, threshold=0.2)
    assert hits and all(h["module"] == MODULE_ERROR_HARM for h in hits)
    assert all(h["exercise_id"].startswith("EP-") for h in hits)
    multi = service.search("塌腰", module=[MODULE_ERROR_HARM, MODULE_STANDARD_ACTION], threshold=0.0)
    assert {h["module"] for h in multi} <= {MODULE_ERROR_HARM, MODULE_STANDARD_ACTION}


def test_search_top_k_and_max_per_doc(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    assert len(service.search("深蹲", top_k=3, threshold=0.0)) == 3
    assert len(service.search("深蹲", top_k=2, max_per_doc=1, threshold=0.0)) == 2
    assert len({h["exercise_id"] for h in service.search("深蹲", top_k=8, max_per_doc=2, threshold=0.0)}) == 4


def test_threshold_and_relax(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    assert service.search("完全无关的查询词", threshold=0.99) == []
    assert service.search("深蹲", threshold=0.99) == [], "无候选达到阈值时返回空列表"
    # 阈值恰好略高于最高 rank_score：relax=True 放宽 0.1 后返回并标记；relax=False 则为空
    top = service.search("深蹲", threshold=0.0, top_k=1)[0]["rank_score"]
    strict = service.search("深蹲", threshold=top + 0.05, relax=False)
    relaxed = service.search("深蹲", threshold=top + 0.05, relax=True)
    assert strict == [] and relaxed and relaxed[0]["relaxed"] is True


def test_exercise_id_boost_and_unknown_module(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    hits = service.search("膝盖向中间靠", module=MODULE_ERROR_HARM, exercise_id="EX-001", threshold=0.0, top_k=3)
    assert hits[0]["exercise_id"] == "EP-003", "EP-003 关联 EX-001，应被提到最前"
    with pytest.raises(RAGConfigError):
        service.search("x", module="nope")


def test_rag_search_contract_alias(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    hits = service.rag_search("平板支撑塌腰", top_k=3, filters={"module": MODULE_STANDARD_ACTION}, min_score=0.2)
    assert len(hits) <= 3 and all(h["module"] == MODULE_STANDARD_ACTION for h in hits)
    assert service.rag_search("") == []


def test_format_context_and_get_chunks(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    hits = service.search("深蹲", threshold=0.2, top_k=3)
    context = service.format_context(hits)
    assert context.startswith("[1] 自重深蹲 · ")
    assert "（出处：S1,S3,S4,S5）" in context
    assert context.count("（出处：") == len(hits), "每个片段一个编号块"
    # max_chars 预算不足时按块截断（至少保留第一块）
    first_only = service.format_context(hits[:1])
    assert service.format_context(hits, max_chars=len(first_only) + 1) == first_only
    assert "出处" not in service.format_context(hits[:1], with_source=False)
    fetched = service.get_chunks([hits[0]["chunk_id"], "not-exist", hits[1]["chunk_id"]])
    assert [f["chunk_id"] for f in fetched] == [hits[0]["chunk_id"], hits[1]["chunk_id"]]
    assert fetched[0]["content"] == hits[0]["content"] and fetched[0]["score"] is None
    assert service.get_chunks([]) == []


def test_asearch_matches_search(indexed):
    import asyncio

    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    sync = service.search("臀桥", threshold=0.2)
    async_hits = asyncio.run(service.asearch("臀桥", threshold=0.2))
    assert [h["chunk_id"] for h in sync] == [h["chunk_id"] for h in async_hits]


# ---------------------------------------------------------------- 写入 / 删除 / 可观测
def test_upsert_records_and_delete(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    n = service.upsert_records([
        {"chunk_id": "EX-099#00", "module": MODULE_STANDARD_ACTION, "title": "测试动作",
         "content": "这是一个通过后台新增的测试条目", "exercise_id": "EX-099", "source_ids": "S1"},
        {"chunk_id": "EP-099#00", "module": MODULE_ERROR_HARM, "title": "测试错误", "content": "错误描述"},
    ])
    assert n == 2 and service.store.count() == 254
    hit = service.get_chunks(["EX-099#00"])[0]
    assert hit["content"] == "这是一个通过后台新增的测试条目" and hit["metadata"]["origin"] == "api"
    service.delete_chunks(["EX-099#00"])
    service.delete_document("EP-099")
    assert service.store.count() == 252
    with pytest.raises(RAGConfigError):
        service.upsert_records([{"chunk_id": "x", "module": "nope", "content": "c"}])
    with pytest.raises(RAGConfigError):
        service.upsert_records([{"chunk_id": "x", "module": MODULE_STANDARD_ACTION, "content": ""}])


def test_health_and_stats(indexed):
    service, _ = indexed
    service.index_knowledge_base(KB_PATH)
    health = service.health()
    assert health["status"] == "ok" and health["chunks"] == 252
    stats = service.stats()
    assert stats["docs"] == 24 and stats["per_module"][MODULE_STANDARD_ACTION] == 132
    assert stats["embedding_model"] == "hash:charngram-384"


def test_search_on_empty_index_returns_empty():
    service = _service()
    assert service.search("深蹲", threshold=0.6) == []
    assert service.health()["status"] == "ok" and service.health()["chunks"] == 0


# ---------------------------------------------------------------- 异常路径
def test_embedding_model_mismatch_raises_and_reindex_fixes():
    service = RAGService(embedding=CharNgramHashEmbedding(dimension=256), store=InMemoryVectorStore(), cfg=_Settings)
    service.index_knowledge_base(KB_PATH)
    service._embedding = CharNgramHashEmbedding(dimension=384)  # 运行期间换了模型
    with pytest.raises(RAGConfigError):
        service.search("深蹲")
    report = service.index_knowledge_base(KB_PATH)  # 重新初始化应自动重建
    assert report.reset is True and report.dimension == 384
    assert service.search("深蹲", threshold=0.2)


def test_unreachable_chroma_raises_unavailable():
    service = RAGService(embedding=CharNgramHashEmbedding(), store=ChromaStore(host="127.0.0.1", port=1), cfg=_Settings)
    with pytest.raises(RAGUnavailableError):
        service.search("深蹲")
    assert service.health()["status"] == "error"


class _FakeResponse:
    def __init__(self, status_code, payload=None, text=""):
        self.status_code = status_code
        self._payload = payload or {"data": []}
        self.text = text or str(self._payload)

    def json(self):
        return self._payload


def test_openai_compatible_embedding_batching_retry_and_auth_error():
    calls = []

    class FakeClient:
        def post(self, url, json=None, headers=None):
            calls.append((url, json["input"], headers))
            n = len(calls)
            if n == 1:
                return _FakeResponse(503, text="busy")
            vec = [[1.0, 0.0] if i % 2 else [0.0, 1.0] for i in range(len(json["input"]))]
            return _FakeResponse(200, {"data": [{"index": i, "embedding": v} for i, v in enumerate(vec)]})

    emb = OpenAICompatibleEmbedding("https://example.invalid/v1/", "sk-test", "test-model", batch_size=2)
    emb.max_retries = 2
    emb._client = FakeClient()  # 注入假客户端，不访问网络
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(rag_mod.time, "sleep", lambda s: None)
        out = emb.embed(["a", "b", "c"])
    assert emb.dimension == 2 and len(out) == 3
    assert calls[0][0].endswith("/embeddings") and calls[0][2]["Authorization"] == "Bearer sk-test"
    assert [c[1] for c in calls[1:]] == [["a", "b"], ["c"]], "按 batch_size 分批"

    class AuthClient:
        def post(self, *a, **k):
            return _FakeResponse(401, text='{"error": "invalid api key"}')

    emb2 = OpenAICompatibleEmbedding("https://example.invalid/v1", "", "m", max_retries=0)
    with pytest.raises(EmbeddingError) as exc:
        emb2._post(AuthClient(), ["x"])
    assert "EMBEDDING_API_KEY" in str(exc.value)


def test_create_embedding_provider_from_settings():
    cfg = SimpleNamespace(EMBEDDING_PROVIDER="hash")
    assert isinstance(rag_mod.create_embedding_provider(cfg), CharNgramHashEmbedding)
    cfg = SimpleNamespace(EMBEDDING_PROVIDER="openai", EMBEDDING_API_BASE="https://x/v1",
                          EMBEDDING_API_KEY="", ANTHROPIC_API_KEY="sk-ant", EMBEDDING_MODEL="m", EMBEDDING_BATCH_SIZE=8)
    provider = rag_mod.create_embedding_provider(cfg)
    assert isinstance(provider, OpenAICompatibleEmbedding) and provider.api_key == "sk-ant"
    with pytest.raises(RAGConfigError):
        rag_mod.create_embedding_provider(SimpleNamespace(EMBEDDING_PROVIDER="bogus"))
    assert isinstance(rag_mod.create_vector_store(SimpleNamespace(RAG_STORE="memory")), InMemoryVectorStore)
