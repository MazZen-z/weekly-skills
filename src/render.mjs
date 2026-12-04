import fs from "node:fs";
import path from "node:path";

/**
 * Escape HTML special characters to prevent markup injection / XSS.
 * @param {string} value
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isCreatedWithinDays(createdAt, generatedAt, days) {
  if (!createdAt) return false;
  const createdMs = Date.parse(createdAt);
  const genMs = Date.parse(generatedAt || new Date().toISOString());
  if (Number.isNaN(createdMs) || Number.isNaN(genMs)) return false;
  return genMs - createdMs <= days * 86400000;
}

function renderCard(item, rank, generatedAt) {
  const isNew = isCreatedWithinDays(item.createdAt, generatedAt, 7);
  const kindLabel =
    item.kind === "collection"
      ? `合集 · ${item.skillCount} 个 Skill`
      : item.kind === "single"
        ? "单 Skill"
        : "相关生态";

  const kindClass =
    item.kind === "collection" ? "badge-collection" : item.kind === "single" ? "badge-single" : "badge-eco";

  const deltaHtml =
    typeof item.starDelta === "number" && item.starDelta > 0
      ? `<span class="delta-badge">+${item.starDelta.toLocaleString("en-US")} 本周</span>`
      : "";

  const newBadgeHtml = isNew ? `<span class="new-badge">NEW</span>` : "";

  const skillSampleHtml =
    item.kind === "collection" && Array.isArray(item.skillNames) && item.skillNames.length > 0
      ? `<div class="skill-chips">${item.skillNames
          .slice(0, 4)
          .map((n) => `<span class="skill-chip">${escapeHtml(n)}</span>`)
          .join("")}${item.skillCount > 4 ? `<span class="skill-chip more">+${item.skillCount - 4}</span>` : ""}</div>`
      : "";

  const topicsHtml = (item.topics || [])
    .slice(0, 5)
    .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
    .join("");

  const searchIndex = [
    item.fullName,
    item.content,
    item.usage,
    item.category,
    ...(item.skillNames || []),
    ...(item.topics || []),
  ]
    .join(" ")
    .toLowerCase();

  const skillUrl = item.primarySkillPath
    ? `${item.url}/blob/${encodeURIComponent(item.defaultBranch || "main")}/${item.primarySkillPath
        .split("/")
        .map((s) => encodeURIComponent(s))
        .join("/")}`
    : "";

  const dateLabel = item.createdAt ? `创建 ${item.createdAt.slice(0, 10)}` : `更新 ${String(item.pushedAt || "").slice(0, 10)}`;

  return `
    <article class="card"
      data-search="${escapeHtml(searchIndex)}"
      data-category="${escapeHtml(item.category || "编程开发")}"
      data-kind="${escapeHtml(item.kind || "ecosystem")}">
      <div class="card-header">
        <span class="rank">#${rank}</span>
        <a class="repo-title" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.fullName)}</a>
        <div class="star-group">
          <span class="stars">⭐ ${Number(item.stars || 0).toLocaleString("en-US")}</span>
          ${deltaHtml}
        </div>
      </div>

      <div class="badges-row">
        ${newBadgeHtml}
        <span class="badge ${kindClass}">${escapeHtml(kindLabel)}</span>
        <span class="badge badge-category">${escapeHtml(item.category || "编程开发")}</span>
      </div>

      <div class="section">
        <div class="label">核心内容</div>
        <p>${escapeHtml(item.content)}</p>
      </div>

      <div class="section">
        <div class="label">主要用处</div>
        <p>${escapeHtml(item.usage)}</p>
      </div>

      ${skillSampleHtml}
      ${topicsHtml ? `<div class="tags">${topicsHtml}</div>` : ""}

      <div class="card-footer">
        <div class="meta-left">
          ${item.language ? `<span class="meta-item">💻 ${escapeHtml(item.language)}</span>` : ""}
          <span class="meta-item">🕒 ${escapeHtml(dateLabel)}</span>
        </div>
        <div class="actions">
          <button type="button" class="action-btn copy-btn" data-copy="${escapeHtml(item.installHint)}">复制安装命令</button>
          ${skillUrl ? `<a class="action-link" href="${escapeHtml(skillUrl)}" target="_blank" rel="noopener noreferrer">SKILL.md</a>` : ""}
          <a class="visit-btn" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">查看仓库 →</a>
        </div>
      </div>
    </article>
  `;
}

/**
 * Render self-contained static HTML page for latest index or weekly archive.
 */
export function renderReportHtml(reportData, { isArchive = false } = {}) {
  const {
    weekId,
    generatedAt,
    top,
    starItems = reportData.newItems || [],
    risingItems = [],
    hasPreviousSnapshot = false,
    previousWeekId = null,
    archiveWeeks = [],
  } = reportData;

  const displayDate = String(generatedAt || new Date().toISOString()).slice(0, 10);
  const categories = ["全部", "编程开发", "Agent工作流", "前端设计", "调试测试", "文档写作", "效率工具"];

  const latestHref = isArchive ? "../index.html" : "./index.html";
  const recentWeeks = archiveWeeks.slice(0, 4);
  const recentWeeksHtml = recentWeeks
    .map((w, idx) => {
      const href = idx === 0 ? latestHref : isArchive ? `./${w.weekId}.html` : `./archive/${w.weekId}.html`;
      const isActive = (!isArchive && idx === 0) || (isArchive && w.weekId === weekId);
      const label = idx === 0 ? `${w.weekId} · 最新` : `${w.weekId} (${String(w.generatedAt || "").slice(5, 10)})`;
      return `<a class="week-pill${isActive ? " active" : ""}" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
    })
    .join("");
  const optionsHtml = [
    `<option value="${escapeHtml(latestHref)}">最新周报</option>`,
    ...archiveWeeks.map((w) => {
      const href = isArchive ? `./${w.weekId}.html` : `./archive/${w.weekId}.html`;
      const selected = w.weekId === weekId && isArchive ? " selected" : "";
      return `<option value="${escapeHtml(href)}"${selected}>${escapeHtml(w.weekId)} (${escapeHtml(String(w.generatedAt || "").slice(0, 10))})</option>`;
    }),
  ].join("");

  const starCardsHtml = starItems.map((item, idx) => renderCard(item, idx + 1, generatedAt)).join("");
  const risingCardsHtml = risingItems.map((item, idx) => renderCard(item, idx + 1, generatedAt)).join("");

  const risingBannerHtml = hasPreviousSnapshot
    ? `<div class="notice">对比上周快照 <strong>${escapeHtml(previousWeekId || "")}</strong> 计算本周新增 Star 增量，帮助你发现正在爆火的实用 Skill。</div>`
    : `<div class="notice">首周已建立基准快照，下周起自动展示本周新增 Star 飙升榜；以下暂展示近期活跃热门 Skill。</div>`;

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GitHub 每周精选 Skill · 每榜 Top ${top} · ${escapeHtml(weekId)}</title>
  <style>
    :root {
      --bg: #f6f8fa; --card: #ffffff; --text: #1f2328; --muted: #656d76;
      --border: #d0d7de; --accent: #0969da; --accent-soft: #ddf4ff;
      --green-bg: #dafbe1; --green-text: #1a7f37;
      --amber-bg: #fff8c5; --amber-text: #9a6700;
      --purple-bg: #fbefff; --purple-text: #8250df;
      --chip-bg: #eff1f3;
    }
    [data-theme="dark"] {
      --bg: #0d1117; --card: #161b22; --text: #e6edf3; --muted: #8b949e;
      --border: #30363d; --accent: #58a6ff; --accent-soft: #1f2d3d;
      --green-bg: #12261e; --green-text: #3fb950;
      --amber-bg: #2b2111; --amber-text: #d29922;
      --purple-bg: #271b38; --purple-text: #bc8cff;
      --chip-bg: #21262d;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg); color: var(--text); line-height: 1.6; padding: 28px 16px 56px;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .container { max-width: 1180px; margin: 0 auto; }
    .topbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
    .title-block h1 { font-size: 1.75rem; font-weight: 700; letter-spacing: -0.02em; }
    .title-block p { color: var(--muted); font-size: 0.9rem; margin-top: 4px; }
    .controls { display: flex; align-items: center; gap: 8px; }
    .recent-weeks {
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
      margin-bottom: 16px; padding: 10px 14px; border-radius: 10px;
      background: var(--card); border: 1px solid var(--border);
    }
    .recent-label { font-size: 0.84rem; font-weight: 600; color: var(--muted); margin-right: 4px; }
    .week-pill {
      display: inline-flex; align-items: center; padding: 4px 11px; border-radius: 999px;
      border: 1px solid var(--border); background: var(--chip-bg); color: var(--text);
      font-size: 0.8rem; font-weight: 500; text-decoration: none;
    }
    .week-pill:hover { border-color: var(--accent); color: var(--accent); }
    .week-pill.active { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); font-weight: 600; }
    .archive-select, .theme-btn {
      padding: 7px 12px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--card); color: var(--text); font-size: 0.85rem; cursor: pointer;
    }
    .tabs { display: flex; gap: 8px; border-bottom: 1px solid var(--border); margin-bottom: 16px; }
    .tab-btn {
      background: none; border: none; border-bottom: 2px solid transparent; padding: 10px 14px;
      color: var(--muted); font-size: 0.95rem; font-weight: 600; cursor: pointer;
    }
    .tab-btn.active { color: var(--accent); border-bottom-color: var(--accent); }
    .filters { display: flex; flex-direction: column; gap: 10px; margin-bottom: 20px; }
    .search-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .search-input {
      flex: 1; min-width: 240px; padding: 10px 14px; border-radius: 8px;
      border: 1px solid var(--border); background: var(--card); color: var(--text); font-size: 0.92rem; outline: none;
    }
    .search-input:focus { border-color: var(--accent); }
    .pill-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .pill {
      padding: 4px 12px; border-radius: 999px; border: 1px solid var(--border);
      background: var(--card); color: var(--muted); font-size: 0.8rem; cursor: pointer;
    }
    .pill.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); font-weight: 600; }
    .notice {
      background: var(--accent-soft); color: var(--text); border: 1px solid var(--border);
      border-radius: 10px; padding: 10px 14px; font-size: 0.88rem; margin-bottom: 16px;
    }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 18px; }
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 12px;
      padding: 18px; display: flex; flex-direction: column; gap: 11px;
      transition: transform 0.15s ease, border-color 0.15s ease;
    }
    .card:hover { transform: translateY(-2px); border-color: var(--accent); }
    .card-header { display: flex; align-items: flex-start; gap: 8px; }
    .rank { font-weight: 700; color: var(--accent); font-size: 0.95rem; padding-top: 2px; }
    .repo-title { font-weight: 600; font-size: 1.02rem; color: var(--text); text-decoration: none; word-break: break-all; flex: 1; }
    .repo-title:hover { color: var(--accent); text-decoration: underline; }
    .star-group { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; white-space: nowrap; }
    .stars { font-size: 0.85rem; font-weight: 600; color: var(--amber-text); }
    .delta-badge { font-size: 0.72rem; font-weight: 600; background: var(--green-bg); color: var(--green-text); padding: 1px 6px; border-radius: 999px; }
    .badges-row { display: flex; flex-wrap: wrap; gap: 6px; }
    .badge { font-size: 0.74rem; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
    .new-badge { font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: var(--green-bg); color: var(--green-text); }
    .badge-single { background: var(--accent-soft); color: var(--accent); }
    .badge-collection { background: var(--purple-bg); color: var(--purple-text); }
    .badge-eco { background: var(--chip-bg); color: var(--muted); }
    .badge-category { background: var(--chip-bg); color: var(--text); }
    .section .label { font-size: 0.74rem; font-weight: 600; color: var(--muted); margin-bottom: 2px; }
    .section p { font-size: 0.88rem; }
    .skill-chips, .tags { display: flex; flex-wrap: wrap; gap: 5px; }
    .skill-chip { background: var(--chip-bg); color: var(--text); font-size: 0.74rem; padding: 2px 7px; border-radius: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .tag { background: var(--accent-soft); color: var(--accent); font-size: 0.73rem; padding: 2px 8px; border-radius: 999px; }
    .card-footer {
      margin-top: auto; border-top: 1px solid var(--border); padding-top: 10px;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
      font-size: 0.78rem; color: var(--muted);
    }
    .meta-left { display: flex; flex-wrap: wrap; gap: 8px; }
    .actions { display: flex; align-items: center; gap: 10px; margin-left: auto; }
    .action-btn {
      background: var(--chip-bg); color: var(--text); border: 1px solid var(--border);
      border-radius: 6px; padding: 3px 8px; font-size: 0.76rem; cursor: pointer;
    }
    .action-btn:hover { border-color: var(--accent); color: var(--accent); }
    .action-link, .visit-btn { color: var(--accent); text-decoration: none; font-weight: 600; }
    .action-link:hover, .visit-btn:hover { text-decoration: underline; }
    .empty-state {
      text-align: center; padding: 48px 16px; color: var(--muted);
      border: 1px dashed var(--border); border-radius: 12px; margin-top: 12px;
    }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="container">
    <header class="topbar">
      <div class="title-block">
        <h1>GitHub 每周精选 Skill（每榜 Top ${top}）</h1>
        <p>周期：${escapeHtml(weekId)}（星标排行 Top ${top} + 本周飙升 Top ${top}） · 更新于 ${escapeHtml(displayDate)}</p>
      </div>
      <div class="controls">
        <select class="archive-select" id="archiveSelect" aria-label="切换往期周报">
          ${optionsHtml}
        </select>
        <button type="button" class="theme-btn" id="themeToggle">🌓 切换主题</button>
      </div>
    </header>

    ${recentWeeksHtml ? `<div class="recent-weeks" aria-label="最近一个月周报直达"><span class="recent-label">📅 最近 4 周：</span>${recentWeeksHtml}</div>` : ""}

    <nav class="tabs" role="tablist">
      <button type="button" class="tab-btn active" data-tab="stars">⭐ 星标排行 (${starItems.length})</button>
      <button type="button" class="tab-btn" data-tab="rising">📈 本周飙升 (${risingItems.length})</button>
    </nav>

    <section class="filters">
      <div class="search-row">
        <input type="text" id="searchInput" class="search-input" placeholder="搜索 Skill 名称、核心内容、用途或标签..." />
      </div>
      <div class="pill-row" id="categoryPills">
        ${categories
          .map(
            (cat, i) =>
              `<button type="button" class="pill${i === 0 ? " active" : ""}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
          )
          .join("")}
      </div>
      <div class="pill-row" id="kindPills">
        <button type="button" class="pill active" data-kind="all">全部类型</button>
        <button type="button" class="pill" data-kind="single">单 Skill</button>
        <button type="button" class="pill" data-kind="collection">Skill 合集</button>
      </div>
    </section>

    <section id="panel-stars" class="tab-panel">
      <div class="grid">${starCardsHtml}</div>
      <div class="empty-state hidden" id="empty-stars">没有符合当前筛选条件的星标排行 Skill，试试清空搜索词或切换分类。</div>
    </section>

    <section id="panel-rising" class="tab-panel hidden">
      ${risingBannerHtml}
      <div class="grid">${risingCardsHtml}</div>
      <div class="empty-state hidden" id="empty-rising">没有符合当前筛选条件的飙升 Skill，试试清空搜索词或切换分类。</div>
    </section>
  </div>

  <script>
    (function () {
      const root = document.documentElement;
      const savedTheme = localStorage.getItem("weekly-skills-theme");
      const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      root.setAttribute("data-theme", savedTheme || (prefersDark ? "dark" : "light"));

      document.getElementById("themeToggle").addEventListener("click", function () {
        const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
        root.setAttribute("data-theme", next);
        localStorage.setItem("weekly-skills-theme", next);
      });

      document.getElementById("archiveSelect").addEventListener("change", function (e) {
        if (e.target.value) {
          window.location.href = e.target.value;
        }
      });

      let activeTab = "stars";
      let activeCategory = "全部";
      let activeKind = "all";
      let keyword = "";

      function applyFilters() {
        ["stars", "rising"].forEach(function (tabName) {
          const panel = document.getElementById("panel-" + tabName);
          const cards = panel.querySelectorAll(".card");
          let visibleCount = 0;

          cards.forEach(function (card) {
            const matchKw = !keyword || (card.dataset.search || "").includes(keyword);
            const matchCat = activeCategory === "全部" || card.dataset.category === activeCategory;
            const matchKind = activeKind === "all" || card.dataset.kind === activeKind;
            const show = matchKw && matchCat && matchKind;
            card.classList.toggle("hidden", !show);
            if (show) visibleCount++;
          });

          const emptyEl = document.getElementById("empty-" + tabName);
          if (emptyEl) {
            emptyEl.classList.toggle("hidden", visibleCount > 0);
          }
        });
      }

      document.querySelectorAll(".tab-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          activeTab = btn.dataset.tab;
          document.querySelectorAll(".tab-btn").forEach(function (b) {
            b.classList.toggle("active", b === btn);
          });
          document.getElementById("panel-stars").classList.toggle("hidden", activeTab !== "stars");
          document.getElementById("panel-rising").classList.toggle("hidden", activeTab !== "rising");
        });
      });

      document.getElementById("searchInput").addEventListener("input", function (e) {
        keyword = e.target.value.trim().toLowerCase();
        applyFilters();
      });

      document.getElementById("categoryPills").addEventListener("click", function (e) {
        const btn = e.target.closest(".pill");
        if (!btn) return;
        activeCategory = btn.dataset.cat;
        document.querySelectorAll("#categoryPills .pill").forEach(function (p) {
          p.classList.toggle("active", p === btn);
        });
        applyFilters();
      });

      document.getElementById("kindPills").addEventListener("click", function (e) {
        const btn = e.target.closest(".pill");
        if (!btn) return;
        activeKind = btn.dataset.kind;
        document.querySelectorAll("#kindPills .pill").forEach(function (p) {
          p.classList.toggle("active", p === btn);
        });
        applyFilters();
      });

      function copyText(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          return navigator.clipboard.writeText(text).catch(function () {
            fallbackCopy(text);
          });
        }
        fallbackCopy(text);
        return Promise.resolve();
      }

      function fallbackCopy(text) {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
        } finally {
          document.body.removeChild(ta);
        }
      }

      document.addEventListener("click", function (e) {
        const btn = e.target.closest(".copy-btn");
        if (!btn) return;
        const text = btn.dataset.copy || "";
        if (!text) return;
        copyText(text).then(function () {
          const orig = btn.textContent;
          btn.textContent = "已复制 ✓";
          setTimeout(function () {
            btn.textContent = orig;
          }, 1400);
        });
      });
    })();
  </script>
</body>
</html>
`;
}

/**
 * Write docs/index.html, docs/archive/YYYY-Www.html, docs/manifest.json, and docs/.nojekyll.
 */
export function writeSiteFiles({ outputDir, reportData }) {
  const archiveDir = path.join(outputDir, "archive");
  fs.mkdirSync(archiveDir, { recursive: true });

  const manifestPath = path.join(outputDir, "manifest.json");
  let manifest = [];
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (Array.isArray(parsed)) manifest = parsed;
    } catch {
      manifest = [];
    }
  }

  const starList = reportData.starItems || reportData.newItems || [];
  const entry = {
    weekId: reportData.weekId,
    generatedAt: reportData.generatedAt,
    starCount: starList.length,
    risingCount: reportData.risingItems.length,
  };

  manifest = [entry, ...manifest.filter((item) => item.weekId !== reportData.weekId)].sort((a, b) =>
    String(b.weekId).localeCompare(String(a.weekId))
  );

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  fs.writeFileSync(path.join(outputDir, ".nojekyll"), "", "utf8");

  const enrichedReport = {
    ...reportData,
    archiveWeeks: manifest,
  };

  const indexPath = path.join(outputDir, "index.html");
  const archivePath = path.join(archiveDir, `${reportData.weekId}.html`);

  fs.writeFileSync(indexPath, renderReportHtml(enrichedReport, { isArchive: false }), "utf8");
  fs.writeFileSync(archivePath, renderReportHtml(enrichedReport, { isArchive: true }), "utf8");

  return { indexPath, archivePath, manifestPath, manifest };
}
