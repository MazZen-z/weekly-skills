import fs from "node:fs";
import path from "node:path";

const CATEGORIES = [
  "编程开发",
  "Agent工作流",
  "前端设计",
  "调试测试",
  "文档写作",
  "效率工具",
];

function stripQuotes(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Parse YAML frontmatter (name & description, including > / | multiline blocks) from SKILL.md.
 * @param {string} markdown
 * @returns {{ name: string, description: string, body: string }}
 */
export function parseSkillFrontmatter(markdown) {
  if (!markdown || typeof markdown !== "string") {
    return { name: "", description: "", body: "" };
  }

  const normalized = markdown.replace(/^\uFEFF/, "");
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return { name: "", description: "", body: normalized.trim() };
  }

  const yamlBlock = match[1];
  const body = normalized.slice(match[0].length).trim();
  const lines = yamlBlock.split(/\r?\n/);

  let name = "";
  let description = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;

    const key = kv[1].toLowerCase();
    const rawVal = kv[2].trim();

    if (key !== "name" && key !== "description") continue;

    if (rawVal === ">" || rawVal === "|" || rawVal === ">-" || rawVal === "|-") {
      const folded = rawVal.startsWith(">");
      const blockLines = [];
      let j = i + 1;
      while (j < lines.length) {
        const nextLine = lines[j];
        if (nextLine.trim() === "") {
          blockLines.push("");
          j++;
          continue;
        }
        if (/^[ \t]+/.test(nextLine)) {
          blockLines.push(nextLine.trim());
          j++;
        } else {
          break;
        }
      }
      i = j - 1;
      const joined = folded
        ? blockLines.filter(Boolean).join(" ").replace(/\s+/g, " ").trim()
        : blockLines.join("\n").trim();
      if (key === "name") name = joined;
      if (key === "description") description = joined;
    } else {
      const val = stripQuotes(rawVal);
      if (key === "name") name = val;
      if (key === "description") description = val;
    }
  }

  return { name, description, body };
}

/**
 * Decode common HTML entities (named & numeric) cleanly.
 * @param {string} value
 */
export function decodeHtmlEntities(value) {
  if (!value || typeof value !== "string") return "";
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&middot;/gi, "·")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number.parseInt(num, 10);
      if (code === 160 || code < 32) return " ";
      return String.fromCodePoint(code);
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      if (code === 160 || code < 32) return " ";
      return String.fromCodePoint(code);
    });
}

/**
 * Strip markdown/HTML noise and collapse whitespace into clean readable text.
 * @param {string} md
 * @param {number} [maxChars]
 */
export function cleanMarkdownText(md, maxChars = 240) {
  if (!md || typeof md !== "string") return "";
  let text = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*\|.*\|\s*$/gm, " ")
    .replace(/^\s*[-*_]{3,}\s*$/gm, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*>]\s+/gm, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");

  text = decodeHtmlEntities(text).replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();

  if (text.length > maxChars) {
    return `${text.slice(0, maxChars).trim()}...`;
  }
  return text;
}

/**
 * Infer a category from repo metadata, SKILL.md frontmatter, and README text.
 */
export function inferCategory(repo, skillMeta = { name: "", description: "", body: "" }, readme = "") {
  const haystack = [
    repo.fullName,
    repo.description,
    (repo.topics || []).join(" "),
    skillMeta.name,
    skillMeta.description,
    (skillMeta.body || "").slice(0, 800),
    (readme || "").slice(0, 800),
  ]
    .join(" ")
    .toLowerCase();

  const rules = [
    {
      category: "调试测试",
      keywords: ["test", "debug", "playwright", "pytest", "jest", "vitest", "lint", "qa", "bug", "e2e", "security", "audit", "review"],
    },
    {
      category: "前端设计",
      keywords: ["ui", "ux", "css", "tailwind", "react", "vue", "frontend", "design", "figma", "component", "animation", "web"],
    },
    {
      category: "文档写作",
      keywords: ["doc", "markdown", "readme", "pdf", "docx", "pptx", "slide", "writing", "blog", "translate", "note", "obsidian"],
    },
    {
      category: "Agent工作流",
      keywords: ["workflow", "orchestrat", "multi-agent", "subagent", "swarm", "plan", "brainstorm", "memory", "context", "mcp", "skill"],
    },
    {
      category: "效率工具",
      keywords: ["cli", "terminal", "shell", "automate", "cron", "slack", "notion", "calendar", "email", "excel", "csv", "search"],
    },
    {
      category: "编程开发",
      keywords: ["code", "git", "api", "backend", "database", "sql", "docker", "k8s", "python", "typescript", "rust", "go", "refactor", "build"],
    },
  ];

  let bestCategory = "编程开发";
  let bestScore = 0;

  for (const rule of rules) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (haystack.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  return bestCategory;
}

/**
 * Build a concise install/clone hint for a repo.
 */
export function buildInstallHint(repo) {
  if (repo.skillCount > 0) {
    return `npx skills add ${repo.fullName}`;
  }
  return `git clone ${repo.url}.git`;
}

export function loadSummaryCache(cachePath) {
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

export function saveSummaryCache(cachePath, cache) {
  if (!cachePath) return;
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2), "utf8");
}

function isLowQualitySnippet(text, contentText = "") {
  if (!text) return true;
  const meaningful = text.replace(/[\s\p{P}\p{S}]+/gu, "");
  if (meaningful.length < 18) return true;
  if (/^https?:\/\//i.test(text)) return true;
  if (/^(!|~\/|\$\s|npx\s|npm\s|pnpm\s|yarn\s|git\s|curl\s|pip\s|uv\s|brew\s|cd\s|export\s)/i.test(text)) {
    return true;
  }
  if (/\s--skill\s|\bbin\/[a-z0-9_-]+/i.test(text)) return true;
  if (/^(if the line above|replace with description|run this once)/i.test(text)) return true;
  if ((text.match(/[·|]/g) || []).length >= 2) return true;
  if (/^[「“"']/.test(text) && /(?:——|—)/.test(text)) return true;

  if (contentText) {
    const normA = text.toLowerCase().replace(/\s+/g, "").slice(0, 60);
    const normB = contentText.toLowerCase().replace(/\s+/g, "");
    if (normA.length >= 16 && normB.includes(normA)) {
      return true;
    }
  }
  return false;
}

function extractUsageParagraph(primarySrc, secondarySrc, contentText, repo) {
  const sources = [primarySrc, secondarySrc].filter(Boolean);
  for (const src of sources) {
    const sectionMatch = src.match(
      /(?:^|\n)#{1,4}\s*(?:when to use|usage|use cases|features|what it does|overview|why|purpose|适用场景|主要用处|核心功能|功能介绍|简介)[^\n]*\r?\n+([\s\S]{20,700}?)(?=\r?\n#{1,4}\s|\n```|$)/i
    );
    if (sectionMatch) {
      const cleaned = cleanMarkdownText(sectionMatch[1], 220);
      if (!isLowQualitySnippet(cleaned, contentText)) return cleaned;
    }
  }

  for (const src of sources) {
    const paragraphs = src
      .replace(/```[\s\S]*?```/g, "")
      .split(/\r?\n\s*\r?\n/)
      .filter((p) => !/^\s*#{1,6}\s/.test(p))
      .map((p) => cleanMarkdownText(p, 220))
      .filter((p) => !isLowQualitySnippet(p, contentText));
    if (paragraphs.length > 0) {
      return paragraphs[0];
    }
  }

  if (repo.skillCount > 1 && Array.isArray(repo.skillNames) && repo.skillNames.length > 0) {
    const sample = repo.skillNames.slice(0, 3).join("、");
    return `收录 ${repo.skillCount} 个可复用 Agent Skill（如 ${sample}），可通过下方命令安装并在 Claude Code / Codex / Cursor 等客户端中使用。`;
  }
  if (repo.skillCount === 1) {
    return "独立 SKILL.md 技能包，支持通过下方命令一键安装，点击 SKILL.md 可查看完整触发条件与工作流说明。";
  }
  return "面向 AI Agent 的技能与工具仓库，点击仓库链接或 README 查看安装配置与具体使用场景。";
}

function buildFallbackSummary(repo, skillMeta) {
  const isCollection = repo.skillCount > 1;
  let content = isCollection
    ? cleanMarkdownText(repo.description, 220) || cleanMarkdownText(skillMeta.description, 220) || "暂无仓库简介"
    : cleanMarkdownText(skillMeta.description, 220) || cleanMarkdownText(repo.description, 220) || "暂无仓库简介";

  if (isCollection && Array.isArray(repo.skillNames) && repo.skillNames.length > 0) {
    const sample = repo.skillNames.slice(0, 4).join("、");
    const suffix = repo.skillCount > 4 ? "等" : "";
    content = `包含 ${repo.skillCount} 个 Skill（${sample}${suffix}）。${content}`;
  }

  const usage = isCollection
    ? extractUsageParagraph(repo.readmeText, skillMeta.body, content, repo)
    : extractUsageParagraph(skillMeta.body, repo.readmeText, content, repo);
  const category = inferCategory(repo, skillMeta, repo.readmeText);

  return { content, usage, category };
}

async function requestLlmSummary(repo, skillMeta, { apiKey, baseUrl, model }) {
  const prompt = [
    "请根据以下 GitHub AI Agent Skill 仓库信息，用简洁、自然的中文输出严格 JSON，包含三个字段：",
    '1. "content": 1-2 句话说明这个 Skill 包含什么核心内容或能力；',
    '2. "usage": 1-2 句话说明它的主要用处与适用场景；',
    `3. "category": 必须从以下 6 个分类中选一个：${CATEGORIES.join("、")}。`,
    "只输出合法 JSON，不要包含任何 Markdown 代码块标记或额外解释。",
    "",
    `仓库名: ${repo.fullName}`,
    `仓库简介: ${repo.description || "无"}`,
    `类型: ${repo.kind} (SKILL.md 数量: ${repo.skillCount})`,
    `包含 Skill 名称: ${(repo.skillNames || []).slice(0, 8).join(", ") || "无"}`,
    `Topics: ${(repo.topics || []).join(", ") || "无"}`,
    `SKILL.md Frontmatter: name=${skillMeta.name || "无"}, description=${skillMeta.description || "无"}`,
    `SKILL.md 正文摘录:\n${(skillMeta.body || "").slice(0, 1500)}`,
    `README 摘录:\n${(repo.readmeText || "").slice(0, 1200)}`,
  ].join("\n");

  const endpoint = `${(baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "")}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`HTTP ${resp.status} ${errText.slice(0, 120)}`);
  }

  const data = await resp.json();
  let raw = data?.choices?.[0]?.message?.content?.trim() || "";
  raw = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const parsed = JSON.parse(raw);

  const category = CATEGORIES.includes(parsed.category)
    ? parsed.category
    : inferCategory(repo, skillMeta, repo.readmeText);

  return {
    content: String(parsed.content || "").trim(),
    usage: String(parsed.usage || "").trim(),
    category,
  };
}

/**
 * Summarize an array of repos using LLM (when configured) or deterministic fallback, with caching.
 */
export async function summarizeRepos(
  repos,
  { apiKey = "", baseUrl = "https://api.openai.com/v1", model = "gpt-4o-mini", noLlm = false, cachePath = "" } = {}
) {
  const useLlm = Boolean(apiKey) && !noLlm;
  const cache = loadSummaryCache(cachePath);
  const summarized = [];

  for (const repo of repos) {
    const skillMeta = parseSkillFrontmatter(repo.primarySkillText || "");
    const cacheKey = `${repo.fullName}@${repo.pushedAt || "unknown"}@${useLlm ? model : "fallback-v3"}`;

    let summary = cache[cacheKey];
    if (!summary || !summary.content || !summary.usage) {
      const fallback = buildFallbackSummary(repo, skillMeta);
      if (useLlm) {
        try {
          const llmResult = await requestLlmSummary(repo, skillMeta, { apiKey, baseUrl, model });
          summary = {
            content: llmResult.content || fallback.content,
            usage: llmResult.usage || fallback.usage,
            category: llmResult.category || fallback.category,
            summarizedBy: model,
          };
        } catch (err) {
          console.warn(`[Warn] LLM 总结 ${repo.fullName} 失败，已自动降级: ${err.message}`);
          summary = { ...fallback, summarizedBy: "fallback" };
        }
      } else {
        summary = { ...fallback, summarizedBy: "fallback" };
      }
      cache[cacheKey] = summary;
    }

    summarized.push({
      ...repo,
      skillMetaName: skillMeta.name || "",
      content: summary.content,
      usage: summary.usage,
      category: CATEGORIES.includes(summary.category) ? summary.category : inferCategory(repo, skillMeta, repo.readmeText),
      installHint: buildInstallHint(repo),
    });
  }

  saveSummaryCache(cachePath, cache);
  return summarized;
}
