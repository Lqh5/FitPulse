#!/usr/bin/env python
"""
Knowledge Base Initialization Script
Issue #6（马锦城 · 102401328，GitHub Issue #13）

读取 FitPulse-KnowledgeBase/ 的 Markdown 条目（frontmatter + H2 章节），
按 H2 切块 → Embedding → 写入 Chroma collection "knowledge_vectors"。

用法（宿主机 / 容器内均可）：
    python scripts/init_knowledge_base.py                 # 全量（标准动作 + 肌肉发力 + 错误姿势）
    python scripts/init_knowledge_base.py --reset         # 删除旧 collection 后重建
    python scripts/init_knowledge_base.py --module standard_action error_harm
    python scripts/init_knowledge_base.py --dry-run       # 只解析切块，不调用 Embedding / Chroma
    python scripts/init_knowledge_base.py --query "深蹲膝盖内扣怎么办" "平板支撑塌腰"   # 建完顺带检索自检
    docker compose exec backend python scripts/init_knowledge_base.py

离线冒烟（无 API Key、无 Chroma 服务）：加 --memory 使用哈希向量 + 进程内存库，
只验证解析/切块/检索逻辑，不代表真实语义效果。
"""
import argparse
import json
import os
import sys
from pathlib import Path

# Add backend to path. On the host this is <repo>/backend; inside the Docker
# image the backend is copied to /app directly (no /app/backend), so fall back
# to the script's parent directory in that case.
_BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if not _BACKEND_DIR.exists():
    _BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_BACKEND_DIR))

from app.config import settings  # noqa: E402
from app.services.rag import (  # noqa: E402
    KB_MODULES,
    RAGError,
    RAGService,
    load_knowledge_chunks,
)


def load_knowledge_entries(base_path, modules=None):
    """Load and chunk all knowledge entries from the knowledge base directory."""
    return load_knowledge_chunks(base_path, modules)


def embed_and_store(service: RAGService, base_path, modules=None, reset=False, batch_size=None):
    """Embed chunks via EmbeddingProvider and store in Chroma."""
    return service.index_knowledge_base(base_path, modules, reset, batch_size)


def _print_chunk_table(chunks) -> None:
    print(f"\n解析到 {len(chunks)} 个知识片段：")
    print(f"  {'模块':<18}{'条目数':>6}{'片段数':>8}")
    by_module: dict = {}
    for c in chunks:
        d = by_module.setdefault(c.module, {"docs": set(), "chunks": 0})
        d["docs"].add(c.exercise_id)
        d["chunks"] += 1
    for module, d in by_module.items():
        print(f"  {module:<18}{len(d['docs']):>6}{d['chunks']:>8}")


def _print_dry_run_samples(chunks) -> None:
    print("\n----- 各模块首个 chunk 的 embedding 文本预览 -----")
    seen = set()
    for c in chunks:
        if c.module in seen:
            continue
        seen.add(c.module)
        print(f"\n[{c.chunk_id}] {c.module} · {c.exercise_name} · {c.section}")
        print(f"source: {c.source}")
        print("metadata:", json.dumps(c.metadata, ensure_ascii=False))
        print("text:\n" + c.text[:600] + ("..." if len(c.text) > 600 else ""))


def _run_queries(service: RAGService, queries, top_k, threshold) -> None:
    for query in queries:
        print(f"\n----- 检索：{query!r}（top_k={top_k}, threshold={threshold}）-----")
        hits = service.search(query, top_k=top_k, threshold=threshold)
        if not hits:
            print("  （无命中：阈值过高，或索引为空）")
            continue
        for i, h in enumerate(hits, 1):
            flag = " [relaxed]" if h.get("relaxed") else ""
            term = f" 命中别名={h['matched_term']}" if h.get("matched_term") else ""
            print(f"  {i}. {h['chunk_id']:<10} {h['exercise_name']} · {h['section']}"
                  f"  score={h['score']} rank={h['rank_score']}{flag}{term}")
            print(f"     出处: {h['source_ids']} | {h['source'][:80]}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="FitPulse 知识库初始化（切块 → Embedding → Chroma）")
    parser.add_argument("--reset", action="store_true", help="删除旧 collection 后重建（Embedding 模型变更时必须）")
    parser.add_argument("--dry-run", action="store_true", help="只解析切块并预览，不调用 Embedding / Chroma")
    parser.add_argument("--module", nargs="+", choices=KB_MODULES, help="只处理指定模块（默认三个模块全量）")
    parser.add_argument("--kb-path", help="知识库目录（默认 $KNOWLEDGE_BASE_PATH 或 <repo>/FitPulse-KnowledgeBase）")
    parser.add_argument("--batch-size", type=int, help="每批向量化的片段数（默认 EMBEDDING_BATCH_SIZE）")
    parser.add_argument("--memory", action="store_true",
                        help="离线冒烟：哈希向量 + 进程内存库（不访问 Embedding API / Chroma，不落盘）")
    parser.add_argument("--persist-dir", help="使用本地文件型 Chroma（覆盖 CHROMA_PERSIST_DIR）")
    parser.add_argument("--query", nargs="*", default=[], help="建完索引后执行的检索自检查询")
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--threshold", type=float, default=0.6)
    parser.add_argument("--json", action="store_true", help="以 JSON 输出索引结果")
    return parser


def apply_overrides(args) -> None:
    """CLI 参数覆盖 settings（RAGService 在构造时读取）。"""
    if args.persist_dir:
        settings.CHROMA_PERSIST_DIR = args.persist_dir
    if args.memory:
        settings.RAG_STORE = "memory"
        settings.EMBEDDING_PROVIDER = "hash"


def main(argv=None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    args = build_parser().parse_args(argv)

    kb_path = args.kb_path or os.environ.get(
        "KNOWLEDGE_BASE_PATH",
        str(Path(__file__).resolve().parent.parent / "FitPulse-KnowledgeBase"),
    )
    print(f"Initializing knowledge base from: {kb_path}")
    chunks = load_knowledge_entries(kb_path, args.module)
    if not chunks:
        print("No entries found. Skipping embedding.")
        return 2
    _print_chunk_table(chunks)

    if args.dry_run:
        _print_dry_run_samples(chunks)
        print("\n[dry-run] 未调用 Embedding / Chroma。")
        return 0

    apply_overrides(args)
    service = RAGService()
    print(f"Chroma host: {settings.CHROMA_HOST}:{settings.CHROMA_PORT}"
          + (f" (persist: {settings.CHROMA_PERSIST_DIR})" if settings.CHROMA_PERSIST_DIR else "")
          + (" [memory]" if settings.RAG_STORE == "memory" else ""))
    print(f"Embedding: {service.embedding.name}  collection: {settings.RAG_COLLECTION}"
          + ("  [reset]" if args.reset else ""))
    print(f"Embedding {len(chunks)} chunks...")

    try:
        report = embed_and_store(service, kb_path, args.module, args.reset, args.batch_size)
    except RAGError as exc:
        print(f"\n[ERROR] {exc}")
        if type(exc).__name__ == "RAGUnavailableError":
            print("提示：宿主机直连本地 Chroma 时，.env 里 CHROMA_HOST/CHROMA_PORT 应为 localhost/8001；"
                  "或加 --persist-dir ./chroma_data 使用本地文件型 Chroma。")
        return 1

    result = report.as_dict()
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print("\nKnowledge base initialization complete!")
        print(f"  collection   : {result['collection']}")
        print(f"  embedding    : {result['embedding']} ({result['dimension']}d)")
        print(f"  kb_version   : {result['kb_version']}")
        print(f"  documents    : {result['docs']}")
        print(f"  chunks       : {result['chunks']}  ({result['elapsed_seconds']}s)")
        for module, count in result["per_module"].items():
            print(f"    - {module:<18} {count}")
        if result["reset"]:
            print("  note         : collection 已重建")

    if args.query:
        _run_queries(service, args.query, args.top_k, args.threshold)
    return 0


if __name__ == "__main__":
    sys.exit(main())
