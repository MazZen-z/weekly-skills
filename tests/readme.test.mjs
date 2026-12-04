import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  detectSiteBaseUrl,
  parseGitHubPagesUrlFromRemote,
  renderRecentPagesMarkdown,
  updateReadmeRecentPages,
} from "../src/readme.mjs";

test("parseGitHubPagesUrlFromRemote handles HTTPS, SSH, user sites, and non-GitHub URLs", () => {
  assert.equal(
    parseGitHubPagesUrlFromRemote("https://github.com/MazZen-z/weekly-skills.git"),
    "https://mazzen-z.github.io/weekly-skills"
  );
  assert.equal(
    parseGitHubPagesUrlFromRemote("https://github.com/MazZen-z/weekly-skills"),
    "https://mazzen-z.github.io/weekly-skills"
  );
  assert.equal(
    parseGitHubPagesUrlFromRemote("git@github.com:MazZen-z/weekly-skills.git"),
    "https://mazzen-z.github.io/weekly-skills"
  );
  assert.equal(
    parseGitHubPagesUrlFromRemote("https://github.com/MazZen-z/mazzen-z.github.io.git"),
    "https://mazzen-z.github.io"
  );
  assert.equal(parseGitHubPagesUrlFromRemote("https://gitlab.com/user/repo.git"), "");
});

test("detectSiteBaseUrl respects explicit URL > GITHUB_REPOSITORY > fallback", () => {
  assert.equal(
    detectSiteBaseUrl({
      siteBaseUrl: "https://custom.example.com/",
      env: { GITHUB_REPOSITORY: "Other/repo" },
    }),
    "https://custom.example.com"
  );
  assert.equal(
    detectSiteBaseUrl({
      env: { GITHUB_REPOSITORY: "OctoUser/weekly-skills" },
    }),
    "https://octouser.github.io/weekly-skills"
  );
  assert.equal(detectSiteBaseUrl({ env: {} }), "https://mazzen-z.github.io/weekly-skills");
});

test("renderRecentPagesMarkdown caps to 4 weeks and links directly to GitHub Pages URLs", () => {
  const manifest = [
    { weekId: "2026-W49", generatedAt: "2026-12-04T09:00:00Z", starCount: 10, risingCount: 10 },
    { weekId: "2026-W48", generatedAt: "2026-11-27T09:00:00Z", starCount: 10, risingCount: 10 },
    { weekId: "2026-W47", generatedAt: "2026-11-20T09:00:00Z", starCount: 10, risingCount: 10 },
    { weekId: "2026-W46", generatedAt: "2026-11-13T09:00:00Z", starCount: 10, risingCount: 10 },
    { weekId: "2026-W45", generatedAt: "2026-11-06T09:00:00Z", newCount: 14, risingCount: 12 },
  ];

  const md = renderRecentPagesMarkdown(manifest, "https://mazzen-z.github.io/weekly-skills", 4);
  assert.match(md, /https:\/\/mazzen-z\.github\.io\/weekly-skills\/\)/);
  assert.match(md, /https:\/\/mazzen-z\.github\.io\/weekly-skills\/archive\/2026-W49\.html/);
  assert.match(md, /https:\/\/mazzen-z\.github\.io\/weekly-skills\/archive\/2026-W46\.html/);
  assert.match(md, /星标 10 · 飙升 10/);
  assert.doesNotMatch(md, /2026-W45/);
  assert.doesNotMatch(md, /\.\/docs\//);
  assert.match(md, /\*\*2026-W49\*\* `最新`/);

  const legacyMd = renderRecentPagesMarkdown(
    [{ weekId: "2026-W45", generatedAt: "2026-11-06T09:00:00Z", newCount: 14, risingCount: 12 }],
    "https://mazzen-z.github.io/weekly-skills",
    4
  );
  assert.match(legacyMd, /星标 14 · 飙升 12/);
});

test("updateReadmeRecentPages inserts once and updates idempotently on reruns", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ws-readme-"));
  const readmePath = path.join(tmpDir, "README.md");

  fs.writeFileSync(
    readmePath,
    "# Weekly Skills\n\nIntro paragraph.\n\n---\n\n## 核心特性\n\n- Item\n",
    "utf8"
  );

  updateReadmeRecentPages({
    readmePath,
    manifest: [{ weekId: "2026-W48", generatedAt: "2026-11-27T09:00:00Z", newCount: 18, risingCount: 20 }],
    siteBaseUrl: "https://mazzen-z.github.io/weekly-skills",
  });

  const first = fs.readFileSync(readmePath, "utf8");
  assert.match(first, /## 📅 最近一个月周报（点击直接看网页）/);
  assert.ok(first.indexOf("WEEKLY_PAGES_START") < first.indexOf("## 核心特性"));

  updateReadmeRecentPages({
    readmePath,
    manifest: [
      { weekId: "2026-W49", generatedAt: "2026-12-04T09:00:00Z", newCount: 20, risingCount: 20 },
      { weekId: "2026-W48", generatedAt: "2026-11-27T09:00:00Z", newCount: 18, risingCount: 20 },
    ],
    siteBaseUrl: "https://mazzen-z.github.io/weekly-skills",
  });

  const second = fs.readFileSync(readmePath, "utf8");
  assert.equal((second.match(/WEEKLY_PAGES_START/g) || []).length, 1);
  assert.match(second, /2026-W49/);
  assert.match(second, /2026-W48/);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
