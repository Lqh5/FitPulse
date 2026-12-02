# FitPulse RAG 管线设计说明

> Issue：[Issue 6] 马锦城（102401328）— RAG 管线（GitHub Issue #13）
> 可交付物：`backend/app/services/rag.py` + `scripts/init_knowledge_base.py`（+ 单元测试 `tests/test_rag/`）
> 关联契约：`CONTRACT.md`、`docs/contributions/林祺皓_工具Schema与Agent流程编排设计.md` §4.5 / §6.1

---

## 1. 总览

```
FitPulse-KnowledgeBase/*.md            (24 条目：12 动作 + 6 肌肉发力 + 6 错误姿势)
        │  ① 解析 frontmatter，按 H2 切块，拼接名称/别名/属性前缀
        ▼
    252 个 chunk（chunk_id = "EX-001#06"）
        │  ② EmbeddingProvider 向量化（OpenAI 兼容 /embeddings；离线用哈希向量）
        ▼
Chroma collection "knowledge_vectors"  (cosine，metadata 带模块/动作/出处)
        │  ③ 查询：query 向量化 → 取 top-(k×4) 候选
        ▼
    ④ 重排序：名称/别名精确命中加权 + exercise_id 关联加权 → 阈值 0.6 过滤（不足放宽到 0.5）
        ▼
    top-k 片段：chunk_id / module / exercise_id / content / source / score
```

| 模块（契约名） | 目录 | 条目 | 片段 |
|---|---|---|---|
| `standard_action` | `exercises/` | 12（EX-001~012） | 132 |
| `muscle_activation` | `muscle-activation/entries/` | 6（MA-001~006） | 66 |
| `error_harm` | `error-posture/entries/` | 6（EP-001~006） | 54 |

---

## 2. 切块（Chunking）

遵循知识库 README §4.1 的建议，**按 H2 切块而不是按字符硬切**：

- 每个 H2 章节一个 chunk，H3（如“起始位 / 动作过程”）保留在父章节内；
- “知识出处”章节不入库（出处已解析进 `metadata.source` / `source_ids`）；
- 图片行（SVG）不参与向量检索，路径写入 `metadata.image`（相对知识库根目录，24 张均校验存在）。

送入 Embedding 的文本带上下文前缀，避免“呼吸”“起始位”这类短标题失去语义：

```text
动作：自重深蹲（别名：深蹲,徒手深蹲,Bodyweight Squat）
属性：分类=下肢力量；动作模式=squat；难度=入门；器械=无；主要肌群=股四头肌,臀大肌；协同肌群=...
章节：常见错误与纠正

| 错误 | 典型表现 | 纠正方法 | ...
```

**metadata（Chroma 只接受标量，数组以逗号拼接）**：`chunk_id, module, doc_type, exercise_id, name, aliases, slug, section, section_index, source_ids, source, file, image, image_alt, version, last_reviewed` + frontmatter 其余字段（`difficulty, equipment, primary_muscles, movement_pattern, related_exercises, tags...`）。

**chunk_id 确定性**：`{条目 id}#{H2 序号:02d}`，重复执行初始化是幂等 upsert，不会产生重复片段。

---

## 3. Embedding 选型（重要）

系统设计说明书 §4.1.2 写的是“Claude Embedding API / `claude-embedding-3-20250604` / 1536d”，**Anthropic 实际上没有提供 Embedding 接口**，因此实现改为 **OpenAI 兼容的 `POST {EMBEDDING_API_BASE}/embeddings`**，向量维度在首次调用后自动探测，不写死 1536。

`.env` 推荐配置（任选其一）：

| 方案 | `EMBEDDING_API_BASE` | `EMBEDDING_MODEL` | 维度 | 说明 |
|---|---|---|---|---|
| OpenAI（默认） | `https://api.openai.com/v1` | `text-embedding-3-small` | 1536 | 与设计文档维度一致 |
| 硅基流动 | `https://api.siliconflow.cn/v1` | `BAAI/bge-m3` | 1024 | 中文效果好、便宜，推荐 |
| 智谱 | `https://open.bigmodel.cn/api/paas/v4` | `embedding-3` | 2048 | 国内直连 |
| 中转站 | 与 Claude 同一 base | 站点提供的模型 | 自动 | `EMBEDDING_API_KEY` 留空时自动复用 `ANTHROPIC_API_KEY` |

`EMBEDDING_PROVIDER=hash` 为离线兜底（字符 n-gram 哈希向量），只用于冒烟/CI/无 Key 演示，**语义能力有限，不用于生产**。

模型或维度变更后，向量与旧索引不兼容：索引脚本会自动重建 collection；检索时若发现模型/维度不一致会抛 `RAGConfigError` 并提示 `--reset`。

---

## 4. 向量库：Chroma

- collection：`knowledge_vectors`（与数据库设计说明书一致），距离度量 `cosine`（`score = 1 − distance`）；
- 客户端**懒加载**（`import app.services.rag` 不触发 chromadb 导入和网络连接，单测/CI 无需安装）；
- 不设置 Chroma 默认 embedding function，向量全部由本模块计算后写入，避免 0.5.0 默认 ONNX 模型联网下载；
- 连接方式三选一（见 §7）：HttpClient（Docker Compose）/ PersistentClient（本机文件型）/ 内存库（测试）。

---

## 5. 检索与重排序

```
query → Embedding → Chroma.query(n = max(top_k×4, 10), where = {module: ...})
      → 候选 score = 1 − cosine_distance
      → 重排序 rank_score = score + ALIAS_BOOST(0.1，名称/别名命中) + EXERCISE_BOOST(0.15，关联动作命中)
      → 过滤 rank_score ≥ threshold(0.6)；为空且 relax=True → 放宽 0.1 并标记 relaxed=True
      → 可选 max_per_doc 去集中 → top_k
```

- `score` 始终是纯余弦相似度，`rank_score` 才是阈值判断依据（这样“深蹲怎么做”即使某段落余弦 0.55，精确命中“深蹲”也能召回）；
- `module` 支持字符串或列表（Chroma `$or` 过滤），纠错场景可双路：`standard_action` + `error_harm`；
- `exercise_id` 用于“优先返回该动作或与其关联的条目”（`related_exercises` 命中加权），不做硬过滤，避免知识库未覆盖时返回空；
- 返回 `[]` 表示“知识库没有足够相关的内容”（编排层应标记 `KNOWLEDGE_INSUFFICIENT`）；`RAGUnavailableError` 表示向量库不可达（应降级为通用回答，PRD FR-11）。

---

## 6. 对外接口（给编排 / 路由层）

```python
from app.services.rag import rag_service, RAGUnavailableError, RAGConfigError

# 契约别名：rag_search(query, top_k=5, filters={module, exercise_id}, min_score=0.6)  →  list[Chunk]
hits = rag_service.rag_search("深蹲膝盖内扣怎么办", top_k=5,
                             filters={"module": ["standard_action", "error_harm"]})

# FastAPI 异步路由内请用异步版本，避免阻塞事件循环
hits = await rag_service.asearch("平板支撑塌腰", module="standard_action", exercise_id="EX-005")

# 注入 LLM 上下文（带编号与出处，默认 4000 字预算）
context = rag_service.format_context(hits)

# 降级
try:
    hits = await rag_service.asearch(message)
except RAGUnavailableError:
    hits = []   # 通用回答 + 「知识库暂时不可用」
except RAGConfigError:
    ...         # 提示运维重新初始化索引
```

每个片段的字段：

| 字段 | 说明 |
|---|---|
| `chunk_id` | `EX-001#06`，可用于 `matched_chunk_ids` / `references` 溯源 |
| `module` | `standard_action` / `muscle_activation` / `error_harm` |
| `exercise_id` | 条目 id（EX-/MA-/EP-） |
| `exercise_name`, `section` | 条目名与章节 |
| `content` | 原始 Markdown（可直接给 LLM / 前端） |
| `source`, `source_ids` | 出处名称与编号，例如 `S1,S3,S4,S5` |
| `score`, `rank_score` | 余弦相似度 / 重排序得分 |
| `matched_term`, `relaxed` | 命中的别名；是否经阈值放宽召回 |
| `metadata` | 全量 Chroma metadata（含 `image`, `difficulty`, `equipment`, `related_exercises`, `tags`…） |

其他方法：`get_chunks(ids)`、`upsert_records([...])`（后台新增条目后向量化，对应 `knowledge_chunks` 表）、`delete_chunks / delete_document`、`stats()`、`health()`（可直接挂到 `/health`，NFR-24）。

---

## 7. 配置与运行

新增环境变量（已同步到 `.env.example` 与 `CONTRACT.md` §九）：

```bash
# Chroma
CHROMA_HOST=chroma          # Docker Compose 内；宿主机直连本地 Docker 时改为 localhost
CHROMA_PORT=8000            # Docker Compose 内 8000；宿主机映射端口为 8001
CHROMA_PERSIST_DIR=          # 非空则用本地文件型 Chroma（无需起服务）
CHROMA_AUTH_TOKEN=           # 可选
# Embedding
EMBEDDING_PROVIDER=openai    # openai | hash
EMBEDDING_API_BASE=https://api.siliconflow.cn/v1
EMBEDDING_MODEL=BAAI/bge-m3
EMBEDDING_API_KEY=sk-xxx
```

```bash
# A. Docker 一键（README 流程不变）
docker compose up -d
docker compose exec backend python scripts/init_knowledge_base.py --query "深蹲怎么做"

# B. 本机开发（不起 Docker）：本地文件型 Chroma
cd FitPulse && pip install -r backend/requirements.txt
python scripts/init_knowledge_base.py --persist-dir ./chroma_data --query "平板支撑塌腰"

# C. 只看切块结果，不调用任何服务
python scripts/init_knowledge_base.py --dry-run

# D. 离线冒烟（无 Key、无 Chroma）：哈希向量 + 内存库
python scripts/init_knowledge_base.py --memory --threshold 0.3 --query "怎么找臀部发力感"

# 单元测试（离线）
pip install pytest && pytest tests/ -q
```

> Windows 本机开发提示：`chromadb==0.5.0` 在 Windows + Python 3.12 没有预编译的 `chroma-hnswlib`，需要 MSVC 编译；建议 Windows 上直接用 Docker 方案 A，或临时 `pip install "chromadb>=0.6"`（本模块只用到的 `HttpClient / PersistentClient / get_or_create_collection / upsert / query / get / delete` 在 0.5～1.x 接口一致）。

---

## 8. 验证结果

| 验证项 | 方式 | 结果 |
|---|---|---|
| 切块 | `init_knowledge_base.py --dry-run` | 24 条目 → 252 片段（132/66/54），chunk_id 唯一，24 张配图路径存在 |
| 端到端（离线） | `--memory --query ...` | 索引 0.1s；“深蹲膝盖内扣怎么办” → EP-003 + EX-001；“平板支撑塌腰” → EX-005 + EP-001；“臀部发力感” → MA-001 |
| 单元测试 | `pytest tests/ -q` | 24 passed（解析 / 切块 / 索引 / 检索 / 重排序 / 阈值放宽 / 模型不一致 / 不可达降级 / 写入删除 / 健康） |
| Lint | `ruff check app/`（仓库规则） | 通过 |
| 导入安全 | 无 chromadb、无网络环境下 `import app.services.rag` | 通过（懒加载） |

真实 Embedding 模型下的阈值（0.6 / 0.5）需要联调时用实际模型校准：不同模型的余弦分布差异较大（bge-m3 通常偏高，text-embedding-3 偏低），可用 `--threshold` 参数快速试几组查询。

---

## 9. 已知限制 / 后续建议

1. **阈值校准**：用真实模型跑 10～20 组典型问题，确认 0.6 的召回率，必要时按模块调整。
2. **Chroma 版本**：`requirements.txt` 锁定 `chromadb==0.5.0`，而 compose 用 `chromadb/chroma:latest`（1.x）。基础读写兼容，但建议队长统一到 0.6.x 以上（同时解决 Windows 安装问题）。
3. **增量更新**：后台新增条目走 `upsert_records`；Markdown 知识库变更后重跑初始化脚本即可（幂等）。
4. **MySQL 同步**：`knowledge_chunks` 表与 Chroma 的写入顺序建议“MySQL 先落库，再调 `upsert_records`”，失败返回 503/50002 并可重试（API 设计说明书 Q16）。
5. 测试目录 `tests/` 归测试工程师（连向薇）维护，本 PR 只放与 RAG 直接相关的用例，可由其接管扩展（如契约 schema 校验、E2E）。
