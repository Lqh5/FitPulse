"""
pytest 公共配置：把 backend/ 加入 sys.path，使测试可直接 `import app.*`。
运行方式（仓库根目录）：
    pip install pytest
    pytest tests/ -q
"""
import sys
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))
