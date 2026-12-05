import test from "node:test";
import assert from "node:assert/strict";
import { isQualifiedSkillRepo, selectQualifiedRepos } from "../src/github.mjs";

test("selectQualifiedRepos ranks strictly by stars even when verifiedSkill differs", () => {
  const repos = [
    {
      fullName: "small/verified-single",
      name: "verified-single",
      stars: 39716,
      verifiedSkill: true,
      inspected: false,
      topics: ["claude-skills"],
      _broadTopicOnly: false,
    },
    {
      fullName: "big/unverified-collection",
      name: "skills",
      stars: 204207,
      verifiedSkill: false,
      inspected: false,
      topics: ["agent-skills"],
      _broadTopicOnly: false,
    },
    {
      fullName: "mid/verified-collection",
      name: "gstack",
      stars: 142466,
      verifiedSkill: true,
      inspected: true,
      topics: ["agent-skills"],
      _broadTopicOnly: false,
    },
  ];

  const { starRepos } = selectQualifiedRepos(repos, { top: 10 });
  assert.deepEqual(
    starRepos.map((r) => r.fullName),
    ["big/unverified-collection", "mid/verified-collection", "small/verified-single"]
  );
});

test("isQualifiedSkillRepo rejects awesome lists and unrelated broad topic:skills repos", () => {
  assert.equal(
    isQualifiedSkillRepo({
      fullName: "user/awesome-skills",
      name: "awesome-skills",
      verifiedSkill: false,
      inspected: true,
      topics: ["agent-skills"],
    }),
    false
  );

  assert.equal(
    isQualifiedSkillRepo({
      fullName: "alexa/alexa-skills-kit",
      name: "alexa-skills-kit",
      description: "SDK for Alexa voice skills",
      verifiedSkill: false,
      hasSecondaryMarker: false,
      inspected: true,
      topics: ["skills", "alexa"],
      _broadTopicOnly: true,
    }),
    false
  );

  assert.equal(
    isQualifiedSkillRepo({
      fullName: "langgenius/dify",
      name: "dify",
      description: "Build agentic workflows with Claude and skills",
      verifiedSkill: false,
      hasSecondaryMarker: false,
      inspected: false,
      topics: ["agent", "ai", "skills"],
      _broadTopicOnly: true,
    }),
    false
  );

  assert.equal(
    isQualifiedSkillRepo({
      fullName: "ai/coding-skills",
      name: "coding-skills",
      description: "Reusable skills for Claude Code",
      verifiedSkill: true,
      inspected: true,
      topics: ["skills"],
      _broadTopicOnly: true,
    }),
    true
  );
});
