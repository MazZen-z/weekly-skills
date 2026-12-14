# Weekly Skills · GitHub 每周精选 AI Agent Skill

零第三方依赖的 Node.js 22 命令行工具与静态站点生成器：每周自动从 GitHub 挖掘热门且实用的 AI Agent Skill（`SKILL.md`），生成带**星标排行** / **本周飙升**双榜、分类筛选、关键词搜索与往期归档的静态网页，并可通过 GitHub Actions 自动部署到 **GitHub Pages**。


---

<!-- WEEKLY_PAGES_START -->
## 📅 最近一个月周报（点击直接看网页）

> 🔗 **最新一期直达**：[🌐 打开最新周报网页 →](https://mazzen-z.github.io/weekly-skills/)

| 周次 | 更新日期 | 收录规模 | 在线网页 |
|------|----------|----------|----------|
| **2026-W51** `最新` | 2026-12-14 | 星标 10 · 飙升 10 | [🌐 点击看网页 →](https://mazzen-z.github.io/weekly-skills/archive/2026-W51.html) |
| **2026-W50** | 2026-12-07 | 星标 10 · 飙升 10 | [🌐 点击看网页 →](https://mazzen-z.github.io/weekly-skills/archive/2026-W50.html) |
| **2026-W49** | 2026-12-05 | 星标 10 · 飙升 10 | [🌐 点击看网页 →](https://mazzen-z.github.io/weekly-skills/archive/2026-W49.html) |

*最多展示最近 4 周（近一个月）的 GitHub Pages 在线网页入口，每次运行后自动滚动更新；更早周报可在网页右上角归档切换。*
<!-- WEEKLY_PAGES_END -->
---

## 核心特性

- **双榜挖掘，兼顾经典高星与本周黑马**：
  - **星标排行 Top 10**：按 GitHub Star 总数降序展示经 `SKILL.md` 校验的热门实用 Skill 仓库。
  - **本周飙升 Top 10**：对比 `data/snapshots/` 历史周快照计算 **本周新增 Star（`+N 本周`）**，抓住突然爆火的实用项目（首周建好基准快照，第二周起自动生效）。
- **真 Skill 校验**：通过 Git Tree API 验证仓库内是否真实包含 `SKILL.md`，区分「单 Skill」与「Skill 合集（含 N 个）」，过滤纯链接清单。
- **零成本可用，支持大模型中文提炼**：
  - 通过 `raw.githubusercontent.com` 拉取 `SKILL.md` 和 `README.md`，不消耗 GitHub REST API 额度。
  - 配置任意 OpenAI 兼容大模型（DeepSeek / OpenAI / 硅基流动 / Gemini 等）即可自动生成中文「核心内容 / 主要用处 / 分类」，并本地缓存避免重复调用。
  - 不配任何 Key 也能直接运行，自动解析 `SKILL.md` Frontmatter 与正文作为摘要。
- **一键本地运行 & 离线浏览**：双击 `run.bat` 或运行 `run.ps1` 即可生成并自动打开 `docs/index.html`，支持切换往期归档与亮/暗主题。

---

## 本地一键使用（Windows）

前提：本机已安装 **Node.js 22+**（零依赖，无需 `npm install`）。

1. **双击 `run.bat`**（或在 PowerShell 运行）：
   ```powershell
   .\run.ps1
   ```
   常用参数：
   ```powershell
   .\run.ps1 -Top 10 -Days 30        # 自定义数量与活跃回溯天数
   .\run.ps1 -NoLlm                  # 强制不用大模型，纯本地摘要
   .\run.ps1 -NoOpen                 # 生成后不自动打开浏览器
   ```
2. **直接使用 Node CLI**：
   ```powershell
   node src/cli.mjs --top 10 --days 30
   ```

---

## 可选配置（`.env`）

复制 `.env.example` 为 `.env`，按需填入（不填也可正常运行）：

```ini
# 提高 GitHub API 额度到 5000 次/小时
GITHUB_TOKEN=ghp_xxxxxxxxxxxxxxxxxxxx

# 接入大模型自动生成中文「内容与用处」（示例为 DeepSeek）
LLM_API_KEY=sk-xxxxxxxxxxxxxxxxxxxx
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat
```
