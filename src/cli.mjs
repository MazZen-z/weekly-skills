import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadEnvFile } from "./env.mjs";
import { collectSkillRepos } from "./github.mjs";
import { computeRisingBoard, findPreviousSnapshot, getIsoWeekId, saveWeeklySnapshot } from "./snapshot.mjs";
import { summarizeRepos } from "./summarize.mjs";
import { writeSiteFiles } from "./render.mjs";
import { detectSiteBaseUrl, updateReadmeRecentPages } from "./readme.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

function printHelp() {
  console.log(`
weekly-skills - 收集 GitHub 每周最新实用 AI Agent Skill Top N 并生成静态网页

用法:
  node src/cli.mjs [选项]

选项:
  --top <n>           每个榜单展示数量（默认: 10，星标排行与本周飙升各 Top 10）
  --days <n>          活跃飙升榜回溯天数（默认: 30）
  --no-llm            禁用大模型总结，强制使用 SKILL.md / README 摘要
  --output-dir <dir>  网页输出目录（默认: docs）
  --site-url <url>    GitHub Pages 根地址（默认自动从 git remote 检测）
  -h, --help          显示帮助信息
`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      top: { type: "string", default: "10" },
      days: { type: "string", default: "30" },
      "no-llm": { type: "boolean", default: false },
      "output-dir": { type: "string", default: "docs" },
      "site-url": { type: "string", default: "" },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    printHelp();
    return;
  }

  loadEnvFile(path.join(ROOT_DIR, ".env"));

  const top = Math.max(1, Number.parseInt(values.top, 10) || 10);
  const days = Math.max(1, Number.parseInt(values.days, 10) || 30);
  const noLlm = Boolean(values["no-llm"]);
  const outputDir = path.resolve(ROOT_DIR, values["output-dir"] || "docs");
  const snapshotsDir = path.join(ROOT_DIR, "data", "snapshots");
  const cachePath = path.join(ROOT_DIR, "data", "cache", "summaries.json");
  const treeCachePath = path.join(ROOT_DIR, "data", "cache", "trees.json");

  const ghToken = process.env.GITHUB_TOKEN || "";
  const llmApiKey = process.env.LLM_API_KEY || "";
  const llmBaseUrl = process.env.LLM_BASE_URL || "https://api.openai.com/v1";
  const llmModel = process.env.LLM_MODEL || "gpt-4o-mini";

  const now = new Date();
  const weekId = getIsoWeekId(now);
  const generatedAt = now.toISOString();

  console.log(`[Start] 周次 ${weekId} | Top ${top} | 近 ${days} 天 | LLM: ${llmApiKey && !noLlm ? llmModel : "降级摘要"}`);

  const { starRepos, watchlistRepos, rateLimitRemaining } = await collectSkillRepos({
    days,
    top,
    token: ghToken,
    treeCachePath,
  });

  const previousSnapshot = findPreviousSnapshot(snapshotsDir, weekId);
  const risingBoard = computeRisingBoard(watchlistRepos, previousSnapshot, top);

  // Deduplicate union of both boards so each repo is summarized only once
  const uniqueMap = new Map();
  for (const repo of [...starRepos, ...risingBoard.items]) {
    const key = repo.fullName.toLowerCase();
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, repo);
    }
  }

  const uniqueRepos = Array.from(uniqueMap.values());
  console.log(`[Info] 开始生成中文摘要（共 ${uniqueRepos.length} 个去重仓库）...`);

  const summarizedList = await summarizeRepos(uniqueRepos, {
    apiKey: llmApiKey,
    baseUrl: llmBaseUrl,
    model: llmModel,
    noLlm,
    cachePath,
  });

  const summaryByName = new Map(summarizedList.map((item) => [item.fullName.toLowerCase(), item]));

  const starItems = starRepos.map((repo) => ({
    ...repo,
    ...(summaryByName.get(repo.fullName.toLowerCase()) || {}),
  }));

  const risingItems = risingBoard.items.map((repo) => ({
    ...repo,
    ...(summaryByName.get(repo.fullName.toLowerCase()) || {}),
  }));

  // Save snapshot for all observed repos (star + full watchlist)
  const snapshotPoolMap = new Map();
  for (const repo of [...starRepos, ...watchlistRepos]) {
    snapshotPoolMap.set(repo.fullName.toLowerCase(), repo);
  }
  const snapshotPath = saveWeeklySnapshot(snapshotsDir, {
    weekId,
    generatedAt,
    days,
    allRepos: Array.from(snapshotPoolMap.values()),
  });

  const { indexPath, archivePath, manifest } = writeSiteFiles({
    outputDir,
    reportData: {
      weekId,
      generatedAt,
      days,
      top,
      starItems,
      risingItems,
      hasPreviousSnapshot: risingBoard.hasPreviousSnapshot,
      previousWeekId: risingBoard.previousWeekId,
    },
  });

  const siteBaseUrl = detectSiteBaseUrl({ rootDir: ROOT_DIR, siteBaseUrl: values["site-url"] });
  const { readmePath } = updateReadmeRecentPages({
    readmePath: path.join(ROOT_DIR, "README.md"),
    manifest,
    siteBaseUrl,
    maxWeeks: 4,
  });

  console.log(`[Done] 星标排行: ${starItems.length} 个 | 本周飙升: ${risingItems.length} 个`);
  if (rateLimitRemaining !== null) {
    console.log(`[Done] GitHub API 剩余额度: ${rateLimitRemaining}`);
  }
  console.log(`[Done] 快照已保存: ${snapshotPath}`);
  console.log(`[Done] 归档已生成: ${archivePath}`);
  console.log(`[Done] 首页已生成: ${indexPath}`);
  console.log(`[Done] README 最近 4 周网页入口已更新: ${readmePath} (${siteBaseUrl})`);
}

main().catch((err) => {
  console.error(`[Error] 执行失败: ${err.stack || err.message}`);
  process.exit(1);
});
