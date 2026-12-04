import fs from "node:fs";
import path from "node:path";

/**
 * Compute UTC ISO 8601 week identifier (e.g. "2026-W49").
 * @param {Date} [date]
 */
export function getIsoWeekId(date = new Date()) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Find the most recent snapshot strictly prior to currentWeekId.
 * @param {string} snapshotsDir
 * @param {string} currentWeekId
 */
export function findPreviousSnapshot(snapshotsDir, currentWeekId) {
  if (!snapshotsDir || !fs.existsSync(snapshotsDir)) {
    return null;
  }

  const files = fs
    .readdirSync(snapshotsDir)
    .filter((name) => /^\d{4}-W\d{2}\.json$/.test(name))
    .map((name) => name.replace(/\.json$/, ""))
    .filter((weekId) => weekId < currentWeekId)
    .sort();

  if (files.length === 0) {
    return null;
  }

  const prevWeekId = files[files.length - 1];
  try {
    const data = JSON.parse(fs.readFileSync(path.join(snapshotsDir, `${prevWeekId}.json`), "utf8"));
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

/**
 * Compute the rising leaderboard from watchlist repos and an optional previous snapshot.
 * @param {Array<object>} watchlistRepos
 * @param {object|null} previousSnapshot
 * @param {number} [top]
 */
export function computeRisingBoard(watchlistRepos, previousSnapshot, top = 10) {
  if (!previousSnapshot || !previousSnapshot.repos) {
    const items = watchlistRepos
      .map((repo) => ({ ...repo, starDelta: null }))
      .sort((a, b) => {
        if (a.verifiedSkill !== b.verifiedSkill) return a.verifiedSkill ? -1 : 1;
        return b.stars - a.stars;
      })
      .slice(0, top);

    return {
      hasPreviousSnapshot: false,
      previousWeekId: null,
      items,
    };
  }

  const prevMap = previousSnapshot.repos;
  const enriched = watchlistRepos.map((repo) => {
    const prev = prevMap[repo.fullName];
    const starDelta = prev ? Math.max(0, repo.stars - (prev.stars ?? 0)) : null;
    return {
      ...repo,
      starDelta,
    };
  });

  const withPositiveDelta = enriched
    .filter((r) => typeof r.starDelta === "number" && r.starDelta > 0)
    .sort((a, b) => (b.starDelta - a.starDelta) || (b.stars - a.stars));

  const seen = new Set(withPositiveDelta.map((r) => r.fullName.toLowerCase()));
  const remainder = enriched
    .filter((r) => !seen.has(r.fullName.toLowerCase()))
    .sort((a, b) => {
      if (a.verifiedSkill !== b.verifiedSkill) return a.verifiedSkill ? -1 : 1;
      return b.stars - a.stars;
    });

  return {
    hasPreviousSnapshot: true,
    previousWeekId: previousSnapshot.weekId || null,
    items: [...withPositiveDelta, ...remainder].slice(0, top),
  };
}

/**
 * Persist current week's star snapshot for future weekly delta calculations.
 */
export function saveWeeklySnapshot(snapshotsDir, { weekId, generatedAt, days, allRepos }) {
  fs.mkdirSync(snapshotsDir, { recursive: true });
  const reposObj = {};
  for (const repo of allRepos) {
    reposObj[repo.fullName] = {
      stars: repo.stars,
      forks: repo.forks ?? 0,
      pushedAt: repo.pushedAt || "",
    };
  }

  const payload = {
    weekId,
    generatedAt,
    days,
    repos: reposObj,
  };

  const outPath = path.join(snapshotsDir, `${weekId}.json`);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  return outPath;
}
