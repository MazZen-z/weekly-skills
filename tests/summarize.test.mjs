import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  cleanMarkdownText,
  inferCategory,
  parseSkillFrontmatter,
  summarizeRepos,
} from "../src/summarize.mjs";

test("parseSkillFrontmatter parses single-line and quoted fields", () => {
  const md = `---
name: "code-reviewer"
description: 'Review PR diffs carefully'
---

# Code Reviewer
Use this skill when reviewing pull requests.`;

  const parsed = parseSkillFrontmatter(md);
  assert.equal(parsed.name, "code-reviewer");
  assert.equal(parsed.description, "Review PR diffs carefully");
  assert.match(parsed.body, /^# Code Reviewer/);
});

test("parseSkillFrontmatter parses folded > and literal | multiline blocks", () => {
  const mdFolded = `---
name: doc-helper
description: >
  Helps draft technical specs
  and architecture notes.
---
Body here.`;
  const parsedFolded = parseSkillFrontmatter(mdFolded);
  assert.equal(parsedFolded.name, "doc-helper");
  assert.equal(parsedFolded.description, "Helps draft technical specs and architecture notes.");

  const mdLiteral = `---
name: test-helper
description: |
  Line one
  Line two
---
Body`;
  const parsedLiteral = parseSkillFrontmatter(mdLiteral);
  assert.equal(parsedLiteral.description, "Line one\nLine two");
});

test("parseSkillFrontmatter handles missing frontmatter", () => {
  const parsed = parseSkillFrontmatter("# Plain README\nSome text.");
  assert.equal(parsed.name, "");
  assert.equal(parsed.description, "");
  assert.match(parsed.body, /Plain README/);
});

test("cleanMarkdownText strips badges, HTML tags, code blocks, and links", () => {
  const raw = `[![Build](https://img.shields.io/badge.svg)](https://example.com)
<h1>Title</h1>
Check [the docs](https://example.com/docs) for details.
\`\`\`js
console.log("hidden");
\`\`\``;
  const cleaned = cleanMarkdownText(raw, 200);
  assert.doesNotMatch(cleaned, /<h1>|console\.log|img\.shields/);
  assert.match(cleaned, /Title Check the docs for details\./);
});

test("inferCategory classifies testing and frontend repos accurately", () => {
  assert.equal(
    inferCategory({ fullName: "user/playwright-qa", description: "E2E testing skill", topics: ["playwright"] }),
    "调试测试"
  );
  assert.equal(
    inferCategory({ fullName: "user/tailwind-ui", description: "Design React UI components", topics: ["figma", "css"] }),
    "前端设计"
  );
});

test("summarizeRepos builds fallback summaries for single and collection skills and writes cache", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ws-sum-"));
  const cachePath = path.join(tmpDir, "summaries.json");

  const repos = [
    {
      fullName: "acme/single-skill",
      url: "https://github.com/acme/single-skill",
      description: "Fallback repo description",
      pushedAt: "2026-12-01T00:00:00Z",
      topics: ["git"],
      kind: "single",
      skillCount: 1,
      skillNames: ["single-skill"],
      primarySkillText: `---\nname: single-skill\ndescription: Inspect git diffs safely.\n---\n\n## When to use\nRun this skill before committing code to catch mistakes.`,
      readmeText: "",
    },
    {
      fullName: "acme/skill-pack",
      url: "https://github.com/acme/skill-pack",
      description: "Collection of useful agent skills",
      pushedAt: "2026-12-01T00:00:00Z",
      topics: ["agent-skills"],
      kind: "collection",
      skillCount: 3,
      skillNames: ["alpha", "beta", "gamma"],
      primarySkillText: "",
      readmeText: "This repository provides three curated skills for daily engineering workflows.",
    },
  ];

  const results = await summarizeRepos(repos, { noLlm: true, cachePath });
  assert.equal(results.length, 2);
  assert.equal(results[0].content, "Inspect git diffs safely.");
  assert.match(results[0].usage, /before committing code/);
  assert.equal(results[0].installHint, "npx skills add acme/single-skill");

  assert.match(results[1].content, /^包含 3 个 Skill（alpha、beta、gamma）。/);
  assert.match(results[1].usage, /curated skills/);
  assert.equal(fs.existsSync(cachePath), true);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
