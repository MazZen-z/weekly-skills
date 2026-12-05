import fs from "node:fs";
import path from "node:path";

const GITHUB_API = "https://api.github.com";
const RAW_BASE = "https://raw.githubusercontent.com";

const DEDICATED_SKILL_TOPICS = new Set([
  "agent-skills",
  "claude-skills",
  "claude-code-skills",
  "codex-skills",
  "cursor-skills",
  "claude-code-plugin",
]);

const AI_AGENT_REGEX =
  /\b(claude|codex|cursor|agent|agents|mcp|copilot|llm|antigravity|windsurf|opencode|openclaw|gemini|skill\.md|ai-agent|coding-agent)\b/i;

function formatDateDaysAgo(days) {
  const date = new Date(Date.now() - days * 86400000);
  return date.toISOString().slice(0, 10);
}

function deriveSkillName(skillPath, repoName) {
  const parts = skillPath.split("/");
  if (parts.length <= 1) {
    return repoName;
  }
  return parts[parts.length - 2];
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runner() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runner());
  await Promise.all(workers);
  return results;
}

function normalizeRepo(rawRepo, { broadTopicOnly = false } = {}) {
  return {
    fullName: rawRepo.full_name,
    name: rawRepo.name,
    url: rawRepo.html_url,
    description: rawRepo.description || "",
    stars: rawRepo.stargazers_count ?? 0,
    forks: rawRepo.forks_count ?? 0,
    language: rawRepo.language || "",
    topics: Array.isArray(rawRepo.topics) ? rawRepo.topics : [],
    defaultBranch: rawRepo.default_branch || "main",
    createdAt: rawRepo.created_at || "",
    pushedAt: rawRepo.pushed_at || "",
    fork: Boolean(rawRepo.fork),
    archived: Boolean(rawRepo.archived),
    disabled: Boolean(rawRepo.disabled),
    _broadTopicOnly: broadTopicOnly,
  };
}

function mergeTaggedCandidates(taggedBatches) {
  const map = new Map();
  for (const { items, broadTopicOnly } of taggedBatches) {
    for (const item of items) {
      if (!item || !item.full_name) continue;
      const repo = normalizeRepo(item, { broadTopicOnly });
      if (repo.fork || repo.archived || repo.disabled) continue;
      const key = repo.fullName.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, repo);
      } else {
        if (repo.stars > existing.stars) {
          map.set(key, {
            ...repo,
            _broadTopicOnly: existing._broadTopicOnly && repo._broadTopicOnly,
          });
        } else {
          existing._broadTopicOnly = existing._broadTopicOnly && repo._broadTopicOnly;
        }
      }
    }
  }
  return Array.from(map.values());
}

function loadTreeCache(cachePath) {
  if (!cachePath || !fs.existsSync(cachePath)) {
    return {};
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveTreeCache(cachePath, cache) {
  if (!cachePath) return;
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2), "utf8");
}

function matchesAiAgent(repo) {
  const haystack = [repo.fullName, repo.description, ...(repo.topics || [])].join(" ");
  return AI_AGENT_REGEX.test(haystack);
}

function hasDedicatedTopic(repo) {
  return (repo.topics || []).some((t) => DEDICATED_SKILL_TOPICS.has(String(t).toLowerCase()));
}

/**
 * Determine whether an enriched repository qualifies as an AI Agent Skill repo.
 */
export function isQualifiedSkillRepo(repo) {
  if (!repo || repo.fork || repo.archived || repo.disabled) {
    return false;
  }
  if (/^awesome-/i.test(repo.name || "") && !repo.verifiedSkill) {
    return false;
  }
  if (repo.verifiedSkill) {
    return true;
  }
  if (repo._broadTopicOnly) {
    return hasDedicatedTopic(repo);
  }
  if (repo.hasSecondaryMarker) {
    return true;
  }
  if (repo.inspected) {
    return hasDedicatedTopic(repo);
  }
  return true;
}

/**
 * Filter qualified skill repos and rank STRICTLY by GitHub stars descending.
 */
export function selectQualifiedRepos(enrichedRepos, { top = 10 } = {}) {
  const qualified = enrichedRepos.filter(isQualifiedSkillRepo).sort((a, b) => {
    const starDiff = (b.stars ?? 0) - (a.stars ?? 0);
    if (starDiff !== 0) return starDiff;
    if (Boolean(a.verifiedSkill) !== Boolean(b.verifiedSkill)) {
      return a.verifiedSkill ? -1 : 1;
    }
    return String(a.fullName || "").localeCompare(String(b.fullName || ""));
  });

  return {
    starRepos: qualified.slice(0, top),
    watchlistRepos: qualified,
  };
}

/**
 * Create a lightweight GitHub REST + raw.githubusercontent.com client.
 * Tracks Search API (10/min unauth) and Core API (60/hr unauth) rate limits separately.
 * @param {{ token?: string }} [options]
 */
export function createGitHubClient({ token } = {}) {
  const state = {
    searchRemaining: null,
    coreRemaining: null,
    searchRateLimited: false,
    coreRateLimited: false,
  };

  function buildHeaders() {
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "weekly-skills-collector/1.0",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  async function requestJson(url, resourceHint = "core", timeoutMs = 20000) {
    if (resourceHint === "search" && state.searchRateLimited) {
      return null;
    }
    if (resourceHint === "core" && state.coreRateLimited) {
      return null;
    }

    try {
      const resp = await fetch(url, {
        headers: buildHeaders(),
        signal: AbortSignal.timeout(timeoutMs),
      });

      const resource = resp.headers.get("x-ratelimit-resource") || resourceHint;
      const rem = resp.headers.get("x-ratelimit-remaining");
      if (rem !== null) {
        const parsedRem = Number.parseInt(rem, 10);
        if (!Number.isNaN(parsedRem)) {
          if (resource === "search") {
            state.searchRemaining = parsedRem;
          } else {
            state.coreRemaining = parsedRem;
          }
        }
      }

      if ((resp.status === 403 || resp.status === 429) && rem === "0") {
        if (resource === "search") {
          state.searchRateLimited = true;
          console.warn(
            "[Warn] GitHub Search API 速率限制已耗尽（未认证每分钟 10 次）。建议设置 GITHUB_TOKEN 或稍后重试。"
          );
        } else {
          state.coreRateLimited = true;
          console.warn(
            "[Warn] GitHub Core API 速率限制已耗尽，将改用 raw.githubusercontent.com 零配额校验。"
          );
        }
        return null;
      }

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => "");
        console.warn(`[Warn] GitHub API 请求返回 ${resp.status}: ${url} ${errBody.slice(0, 160)}`);
        return null;
      }

      return await resp.json();
    } catch (err) {
      console.warn(`[Warn] GitHub API 请求失败 (${url}): ${err.message}`);
      return null;
    }
  }

  async function searchRepos(query, perPage = 50) {
    const params = new URLSearchParams({
      q: query,
      sort: "stars",
      order: "desc",
      per_page: String(Math.min(perPage, 100)),
    });
    const data = await requestJson(`${GITHUB_API}/search/repositories?${params.toString()}`, "search");
    return Array.isArray(data?.items) ? data.items : [];
  }

  async function inspectRepoTree(fullName, defaultBranch) {
    const url = `${GITHUB_API}/repos/${fullName}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`;
    const data = await requestJson(url, "core", 30000);
    if (!data || !Array.isArray(data.tree)) {
      return {
        inspected: false,
        skillFiles: [],
        skillNames: [],
        readmePath: "README.md",
        hasSecondaryMarker: false,
        kind: "ecosystem",
        verifiedSkill: false,
      };
    }

    const blobs = data.tree.filter((entry) => entry.type === "blob" && typeof entry.path === "string");
    const isTemplatePath = (p) => /(^|\/)(template|templates|example|examples)\//i.test(p);
    const skillFiles = blobs
      .map((entry) => entry.path)
      .filter((p) => /(^|\/)SKILL\.md$/i.test(p))
      .sort((a, b) => {
        const tmplDiff = Number(isTemplatePath(a)) - Number(isTemplatePath(b));
        if (tmplDiff !== 0) return tmplDiff;
        const depthDiff = a.split("/").length - b.split("/").length;
        return depthDiff !== 0 ? depthDiff : a.localeCompare(b);
      });

    const rootReadme = blobs.find((entry) => /^readme(\.md|\.txt)?$/i.test(entry.path));
    const readmePath = rootReadme ? rootReadme.path : "README.md";

    const hasSecondaryMarker = blobs.some(
      (entry) =>
        entry.path === ".claude-plugin/plugin.json" ||
        entry.path.startsWith(".claude/commands/") ||
        entry.path.startsWith(".cursor/rules/") ||
        /^skills\/.+\.md$/i.test(entry.path)
    );

    const repoShortName = fullName.split("/")[1] || fullName;
    const skillNames = Array.from(new Set(skillFiles.map((p) => deriveSkillName(p, repoShortName))));
    const kind = skillFiles.length > 1 ? "collection" : skillFiles.length === 1 ? "single" : "ecosystem";

    return {
      inspected: true,
      skillFiles,
      skillNames,
      readmePath,
      hasSecondaryMarker,
      kind,
      verifiedSkill: skillFiles.length > 0,
    };
  }

  async function fetchRawText(fullName, defaultBranch, filePath, maxChars = 4000) {
    if (!filePath) return "";
    const encodedPath = filePath
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/");
    const url = `${RAW_BASE}/${fullName}/${encodeURIComponent(defaultBranch)}/${encodedPath}`;
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "weekly-skills-collector/1.0" },
        signal: AbortSignal.timeout(15000),
      });
      if (!resp.ok) return "";
      const text = await resp.text();
      return text.slice(0, maxChars);
    } catch {
      return "";
    }
  }

  async function probeRawSkill(fullName, defaultBranch) {
    const repoShortName = fullName.split("/")[1] || fullName;
    const rootSkill = await fetchRawText(fullName, defaultBranch, "SKILL.md", 200);
    if (rootSkill) {
      return {
        inspected: false,
        skillFiles: ["SKILL.md"],
        skillNames: [repoShortName],
        readmePath: "README.md",
        hasSecondaryMarker: false,
        kind: "single",
        verifiedSkill: true,
      };
    }
    return {
      inspected: false,
      skillFiles: [],
      skillNames: [],
      readmePath: "README.md",
      hasSecondaryMarker: false,
      kind: "ecosystem",
      verifiedSkill: false,
    };
  }

  return {
    get state() {
      return { ...state };
    },
    searchRepos,
    inspectRepoTree,
    fetchRawText,
    probeRawSkill,
  };
}

/**
 * Collect top-starred and recently active skill repositories, verify SKILL.md presence, and fetch raw docs.
 * @param {{ days?: number, top?: number, token?: string, treeCachePath?: string }} [options]
 */
export async function collectSkillRepos({ days = 30, top = 10, token, treeCachePath = "" } = {}) {
  const client = createGitHubClient({ token });
  const sinceDays = formatDateDaysAgo(days);

  // 6 all-time star queries + 2 watchlist queries = 8 total Search calls (within 10 req/min unauth limit)
  const starQueries = [
    { q: "SKILL.md stars:>=50", broadTopicOnly: false },
    { q: "topic:agent-skills stars:>=50", broadTopicOnly: false },
    { q: "topic:claude-skills stars:>=50", broadTopicOnly: false },
    { q: "topic:claude-code-skills stars:>=50", broadTopicOnly: false },
    { q: "topic:codex-skills stars:>=20", broadTopicOnly: false },
    { q: "topic:skills stars:>=100", broadTopicOnly: true },
  ];

  const watchlistQueries = [
    { q: `SKILL.md pushed:>=${sinceDays} stars:>=15`, broadTopicOnly: false },
    { q: `topic:agent-skills pushed:>=${sinceDays} stars:>=10`, broadTopicOnly: false },
  ];

  const taggedBatches = [];

  console.log("[Info] 检索高星 Skill 仓库（星标排行 Top 候选）...");
  for (const entry of starQueries) {
    const items = await client.searchRepos(entry.q, 50);
    taggedBatches.push({ items, broadTopicOnly: entry.broadTopicOnly });
  }

  console.log(`[Info] 检索近 ${days} 天活跃 Skill 仓库（用于本周飙升榜）...`);
  for (const entry of watchlistQueries) {
    const items = await client.searchRepos(entry.q, 50);
    taggedBatches.push({ items, broadTopicOnly: entry.broadTopicOnly });
  }

  const combinedCandidates = mergeTaggedCandidates(taggedBatches).sort((a, b) => b.stars - a.stars);
  const treeCache = loadTreeCache(treeCachePath);
  const inspectionCache = new Map();

  let cacheHits = 0;
  for (const repo of combinedCandidates) {
    const cacheKey = `${repo.fullName.toLowerCase()}@${repo.pushedAt || ""}`;
    if (treeCache[cacheKey] && treeCache[cacheKey].inspected) {
      inspectionCache.set(repo.fullName.toLowerCase(), treeCache[cacheKey]);
      cacheHits++;
    }
  }

  const concurrency = token ? 5 : 3;
  const inspectCap = token ? 50 : 30;
  const toInspect = [];
  for (const repo of combinedCandidates) {
    const key = repo.fullName.toLowerCase();
    if (!inspectionCache.has(key) && toInspect.length < inspectCap) {
      toInspect.push(repo);
    }
  }

  console.log(
    `[Info] 校验候选仓库 SKILL.md（共 ${combinedCandidates.length} 候选，命中缓存 ${cacheHits}，待校验 ${toInspect.length}）...`
  );

  await runWithConcurrency(toInspect, concurrency, async (repo) => {
    const key = repo.fullName.toLowerCase();
    const cacheKey = `${key}@${repo.pushedAt || ""}`;

    if (
      client.state.coreRateLimited ||
      (client.state.coreRemaining !== null && client.state.coreRemaining <= 2)
    ) {
      const rawFallback = await client.probeRawSkill(repo.fullName, repo.defaultBranch);
      inspectionCache.set(key, rawFallback);
      return;
    }

    const tree = await client.inspectRepoTree(repo.fullName, repo.defaultBranch);
    if (tree.inspected) {
      inspectionCache.set(key, tree);
      treeCache[cacheKey] = tree;
    } else if (client.state.coreRateLimited) {
      inspectionCache.set(key, await client.probeRawSkill(repo.fullName, repo.defaultBranch));
    } else {
      inspectionCache.set(key, tree);
    }
  });

  saveTreeCache(treeCachePath, treeCache);

  function attachTree(repo) {
    const tree = inspectionCache.get(repo.fullName.toLowerCase()) || {
      inspected: false,
      skillFiles: [],
      skillNames: [],
      readmePath: "README.md",
      hasSecondaryMarker: false,
      kind: "ecosystem",
      verifiedSkill: false,
    };
    return {
      ...repo,
      inspected: Boolean(tree.inspected),
      verifiedSkill: Boolean(tree.verifiedSkill),
      skillFiles: tree.skillFiles || [],
      skillNames: tree.skillNames || [],
      skillCount: (tree.skillFiles || []).length,
      primarySkillPath: (tree.skillFiles || [])[0] || "",
      secondarySkillPath: (tree.skillFiles || [])[1] || "",
      readmePath: tree.readmePath || "README.md",
      hasSecondaryMarker: Boolean(tree.hasSecondaryMarker),
      kind: tree.kind || "ecosystem",
    };
  }

  const enrichedAll = combinedCandidates.map(attachTree);
  const { starRepos, watchlistRepos } = selectQualifiedRepos(enrichedAll, { top });

  if (starRepos.length === 0) {
    console.warn("[Warn] 星标排行未检索到符合条件的仓库，请检查检索条件或 GitHub Search 额度。");
  }

  // Fetch raw SKILL.md and README.md for top star + top watchlist candidates (zero REST API quota)
  const docTargetsMap = new Map();
  for (const repo of [...starRepos, ...watchlistRepos.slice(0, Math.max(top * 2, 24))]) {
    docTargetsMap.set(repo.fullName.toLowerCase(), repo);
  }
  const docTargets = Array.from(docTargetsMap.values());

  console.log(`[Info] 拉取 ${docTargets.length} 个仓库的 SKILL.md 与 README 内容（零 API 配额消耗）...`);
  await runWithConcurrency(docTargets, 6, async (repo) => {
    const [primarySkillText, secondarySkillText, readmeText] = await Promise.all([
      repo.primarySkillPath ? client.fetchRawText(repo.fullName, repo.defaultBranch, repo.primarySkillPath, 4500) : Promise.resolve(""),
      repo.secondarySkillPath ? client.fetchRawText(repo.fullName, repo.defaultBranch, repo.secondarySkillPath, 2000) : Promise.resolve(""),
      client.fetchRawText(repo.fullName, repo.defaultBranch, repo.readmePath, 3500),
    ]);
    repo.primarySkillText = primarySkillText;
    repo.secondarySkillText = secondarySkillText;
    repo.readmeText = readmeText;
  });

  for (const repo of watchlistRepos) {
    const fetched = docTargetsMap.get(repo.fullName.toLowerCase());
    if (fetched && fetched !== repo) {
      repo.primarySkillText = fetched.primarySkillText || "";
      repo.secondarySkillText = fetched.secondarySkillText || "";
      repo.readmeText = fetched.readmeText || "";
    }
  }

  return {
    starRepos,
    watchlistRepos,
    rateLimitRemaining: client.state.coreRemaining,
    searchRemaining: client.state.searchRemaining,
  };
}
