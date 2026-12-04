import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const START_MARKER = "<!-- WEEKLY_PAGES_START -->";
const END_MARKER = "<!-- WEEKLY_PAGES_END -->";
const DEFAULT_SITE_URL = "https://mazzen-z.github.io/weekly-skills";

/**
 * Convert a GitHub remote URL into a canonical GitHub Pages base URL.
 * @param {string} remoteUrl
 */
export function parseGitHubPagesUrlFromRemote(remoteUrl) {
  if (!remoteUrl || typeof remoteUrl !== "string") {
    return "";
  }
  const trimmed = remoteUrl.trim();
  const match = trimmed.match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i);
  if (!match) {
    return "";
  }
  const owner = match[1].toLowerCase();
  const repo = match[2];
  if (repo.toLowerCase() === `${owner}.github.io`) {
    return `https://${owner}.github.io`;
  }
  return `https://${owner}.github.io/${repo}`;
}

/**
 * Detect canonical GitHub Pages base URL from explicit option, env, git remote, or default.
 */
export function detectSiteBaseUrl({ rootDir = "", siteBaseUrl = "", env = process.env } = {}) {
  const explicit = (siteBaseUrl || env.SITE_BASE_URL || "").trim().replace(/\/+$/, "");
  if (explicit) {
    return explicit;
  }

  const ghRepo = (env.GITHUB_REPOSITORY || "").trim();
  if (ghRepo && ghRepo.includes("/")) {
    const [owner, repo] = ghRepo.split("/");
    const lowerOwner = owner.toLowerCase();
    if (repo.toLowerCase() === `${lowerOwner}.github.io`) {
      return `https://${lowerOwner}.github.io`;
    }
    return `https://${lowerOwner}.github.io/${repo}`;
  }

  if (rootDir) {
    try {
      const remoteUrl = execFileSync("git", ["remote", "get-url", "origin"], {
        cwd: rootDir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      const parsed = parseGitHubPagesUrlFromRemote(remoteUrl);
      if (parsed) {
        return parsed;
      }
    } catch {
      // Fall through to default URL
    }
  }

  return DEFAULT_SITE_URL;
}

/**
 * Render the Markdown block showcasing the latest up to 4 weeks as live GitHub Pages links.
 */
export function renderRecentPagesMarkdown(manifest = [], siteBaseUrl = DEFAULT_SITE_URL, maxWeeks = 4) {
  const baseUrl = String(siteBaseUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
  const recent = Array.isArray(manifest) ? manifest.slice(0, maxWeeks) : [];

  const rows = recent.map((item, idx) => {
    const weekLabel = idx === 0 ? `**${item.weekId}** \`最新\`` : `**${item.weekId}**`;
    const dateStr = String(item.generatedAt || "").slice(0, 10) || "-";
    const stats = `星标 ${item.starCount ?? item.newCount ?? 0} · 飙升 ${item.risingCount ?? 0}`;
    const pageUrl = `${baseUrl}/archive/${item.weekId}.html`;
    return `| ${weekLabel} | ${dateStr} | ${stats} | [🌐 点击看网页 →](${pageUrl}) |`;
  });

  const tableLines =
    rows.length > 0
      ? [
          "| 周次 | 更新日期 | 收录规模 | 在线网页 |",
          "|------|----------|----------|----------|",
          ...rows,
        ]
      : ["_暂无已生成的周报，运行一次采集脚本后会自动出现。_"];

  return [
    START_MARKER,
    "## 📅 最近一个月周报（点击直接看网页）",
    "",
    `> 🔗 **最新一期直达**：[🌐 打开最新周报网页 →](${baseUrl}/)`,
    "",
    ...tableLines,
    "",
    "*最多展示最近 4 周（近一个月）的 GitHub Pages 在线网页入口，每次运行后自动滚动更新；更早周报可在网页右上角归档切换。*",
    END_MARKER,
  ].join("\n");
}

/**
 * Insert or update the recent 4-week Pages showcase block inside README.md.
 */
export function updateReadmeRecentPages({ readmePath, manifest, siteBaseUrl, maxWeeks = 4 }) {
  const resolvedUrl = String(siteBaseUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
  const block = renderRecentPagesMarkdown(manifest, resolvedUrl, maxWeeks);
  const recentCount = Math.min(Array.isArray(manifest) ? manifest.length : 0, maxWeeks);

  let existing = "";
  if (fs.existsSync(readmePath)) {
    existing = fs.readFileSync(readmePath, "utf8");
  } else {
    fs.mkdirSync(path.dirname(readmePath), { recursive: true });
    existing = "# Weekly Skills · GitHub 每周精选 AI Agent Skill\n";
  }

  let updated;
  const markerPattern = new RegExp(`${START_MARKER}[\\s\\S]*?${END_MARKER}`);
  if (markerPattern.test(existing)) {
    updated = existing.replace(markerPattern, block);
  } else {
    const sepMatch = existing.match(/\r?\n---\r?\n/);
    if (sepMatch && typeof sepMatch.index === "number") {
      const idx = sepMatch.index;
      updated = `${existing.slice(0, idx)}\n\n---\n\n${block}${existing.slice(idx)}`;
    } else {
      updated = `${existing.trimEnd()}\n\n---\n\n${block}\n`;
    }
  }

  fs.writeFileSync(readmePath, updated, "utf8");
  return {
    readmePath,
    siteBaseUrl: resolvedUrl,
    count: recentCount,
  };
}
