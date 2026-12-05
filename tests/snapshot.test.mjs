import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  computeRisingBoard,
  findPreviousSnapshot,
  getIsoWeekId,
  saveWeeklySnapshot,
} from "../src/snapshot.mjs";

test("getIsoWeekId handles normal dates and ISO year boundaries", () => {
  assert.equal(getIsoWeekId(new Date("2026-12-04T10:00:00Z")), "2026-W49");
  // 2021-01-01 is Friday of ISO week 2020-W53
  assert.equal(getIsoWeekId(new Date("2021-01-01T00:00:00Z")), "2020-W53");
  // 2024-12-30 is Monday of ISO week 2025-W01
  assert.equal(getIsoWeekId(new Date("2024-12-30T00:00:00Z")), "2025-W01");
});

test("findPreviousSnapshot skips current and future weeks and picks latest prior week", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ws-snap-"));
  fs.writeFileSync(path.join(tmpDir, "2026-W47.json"), JSON.stringify({ weekId: "2026-W47", repos: {} }));
  fs.writeFileSync(path.join(tmpDir, "2026-W48.json"), JSON.stringify({ weekId: "2026-W48", repos: {} }));
  fs.writeFileSync(path.join(tmpDir, "2026-W49.json"), JSON.stringify({ weekId: "2026-W49", repos: {} }));

  const prev = findPreviousSnapshot(tmpDir, "2026-W49");
  assert.equal(prev?.weekId, "2026-W48");

  const none = findPreviousSnapshot(tmpDir, "2026-W47");
  assert.equal(none, null);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("computeRisingBoard works without prior snapshot and with prior snapshot deltas", () => {
  const watchlist = [
    { fullName: "a/one", stars: 100, verifiedSkill: true },
    { fullName: "b/two", stars: 250, verifiedSkill: false },
    { fullName: "c/three", stars: 180, verifiedSkill: true },
  ];

  const firstRun = computeRisingBoard(watchlist, null, 2);
  assert.equal(firstRun.hasPreviousSnapshot, false);
  assert.equal(firstRun.items.map((r) => r.fullName).join(","), "b/two,c/three");
  assert.equal(firstRun.items[0].starDelta, null);

  const prevSnap = {
    weekId: "2026-W48",
    repos: {
      "a/one": { stars: 40 },   // +60
      "b/two": { stars: 245 },  // +5
      "c/three": { stars: 180 }, // +0
    },
  };

  const secondRun = computeRisingBoard(watchlist, prevSnap, 3);
  assert.equal(secondRun.hasPreviousSnapshot, true);
  assert.equal(secondRun.previousWeekId, "2026-W48");
  assert.equal(secondRun.items[0].fullName, "a/one");
  assert.equal(secondRun.items[0].starDelta, 60);
  assert.equal(secondRun.items[1].fullName, "b/two");
  assert.equal(secondRun.items[1].starDelta, 5);
  assert.equal(secondRun.items[2].fullName, "c/three");
  assert.equal(secondRun.items[2].starDelta, 0);
});

test("saveWeeklySnapshot writes snapshot JSON cleanly", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ws-save-"));
  const filePath = saveWeeklySnapshot(tmpDir, {
    weekId: "2026-W49",
    generatedAt: "2026-12-04T09:00:00Z",
    days: 14,
    allRepos: [{ fullName: "acme/demo", stars: 42, forks: 3, pushedAt: "2026-12-03T00:00:00Z" }],
  });

  const saved = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assert.equal(saved.weekId, "2026-W49");
  assert.equal(saved.repos["acme/demo"].stars, 42);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
