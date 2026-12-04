import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, renderReportHtml } from "../src/render.mjs";

test("escapeHtml escapes dangerous HTML characters", () => {
  const escaped = escapeHtml(`<script>alert("xss" & '1')</script>`);
  assert.equal(escaped, "&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;");
});

test("renderReportHtml renders tabs, badges, escaped content, and proper archive links", () => {
  const reportData = {
    weekId: "2026-W49",
    generatedAt: "2026-12-04T09:00:00.000Z",
    days: 14,
    top: 10,
    hasPreviousSnapshot: true,
    previousWeekId: "2026-W48",
    archiveWeeks: [
      { weekId: "2026-W49", generatedAt: "2026-12-04T09:00:00.000Z" },
      { weekId: "2026-W48", generatedAt: "2026-11-27T09:00:00.000Z" },
    ],
    starItems: [
      {
        fullName: "evil/<script>alert(1)</script>",
        url: "https://github.com/evil/repo",
        stars: 88,
        language: "TypeScript",
        topics: ["agent-skills"],
        defaultBranch: "main",
        createdAt: "2026-12-03T00:00:00Z",
        pushedAt: "2026-12-04T00:00:00Z",
        kind: "collection",
        skillCount: 2,
        skillNames: ["one", "two"],
        primarySkillPath: "skills/one/SKILL.md",
        content: "核心 <img src=x onerror=alert(1)>",
        usage: "用于自动化审查",
        category: "编程开发",
        installHint: "npx skills add evil/repo",
      },
    ],
    risingItems: [
      {
        fullName: "good/rising-skill",
        url: "https://github.com/good/rising-skill",
        stars: 320,
        starDelta: 45,
        language: "Python",
        topics: ["claude-skills"],
        defaultBranch: "main",
        createdAt: "2026-10-01T00:00:00Z",
        pushedAt: "2026-12-04T00:00:00Z",
        kind: "single",
        skillCount: 1,
        skillNames: ["rising-skill"],
        primarySkillPath: "SKILL.md",
        content: "快速生成测试用例",
        usage: "适合前端与接口回归测试",
        category: "调试测试",
        installHint: "npx skills add good/rising-skill",
      },
    ],
  };

  const indexHtml = renderReportHtml(reportData, { isArchive: false });
  assert.match(indexHtml, /GitHub 每周精选 Skill（每榜 Top 10）/);
  assert.match(indexHtml, /⭐ 星标排行 \(1\)/);
  assert.match(indexHtml, /id="panel-stars"/);
  assert.match(indexHtml, /📈 本周飙升 \(1\)/);
  assert.match(indexHtml, /合集 · 2 个 Skill/);
  assert.match(indexHtml, /\+45 本周/);
  assert.match(indexHtml, /NEW/);
  assert.doesNotMatch(indexHtml, /<script>alert\(1\)<\/script>/);
  assert.match(indexHtml, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(indexHtml, /value="\.\/archive\/2026-W48\.html"/);
  assert.match(indexHtml, /class="recent-weeks"/);
  assert.match(indexHtml, /<a class="week-pill active" href="\.\/index\.html">2026-W49 · 最新<\/a>/);
  assert.match(indexHtml, /<a class="week-pill" href="\.\/archive\/2026-W48\.html">2026-W48 \(11-27\)<\/a>/);

  const archiveHtml = renderReportHtml(reportData, { isArchive: true });
  assert.match(archiveHtml, /value="\.\.\/index\.html"/);
  assert.match(archiveHtml, /value="\.\/2026-W48\.html"/);
  assert.match(archiveHtml, /<a class="week-pill active" href="\.\.\/index\.html">2026-W49 · 最新<\/a>/);
  assert.match(archiveHtml, /<a class="week-pill" href="\.\/2026-W48\.html">2026-W48 \(11-27\)<\/a>/);
});
