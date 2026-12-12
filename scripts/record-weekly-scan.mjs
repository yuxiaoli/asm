import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const resourcesFile = "data/skill-index-resources.json";
const indexDir = "data/skill-index";

export function readSkills(root, { requireAll = false, read = readFileSync } = {}) {
  const readJson = (path) => JSON.parse(read(join(root, path), "utf8"));
  const resources = readJson(resourcesFile).repos;
  if (!Array.isArray(resources)) throw new Error("Invalid repository catalogue");
  const ids = new Set();
  for (const { enabled, owner, repo } of resources) {
    if (!enabled) continue;
    if (typeof owner !== "string" || typeof repo !== "string"
      || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) {
      throw new Error("Invalid repository identity");
    }
    let index;
    try {
      index = readJson(join(indexDir, `${owner}_${repo}.json`));
    } catch (error) {
      if (!requireAll && error?.code === "ENOENT") continue;
      throw error;
    }
    if (index.owner !== owner || index.repo !== repo || !Array.isArray(index.skills)) {
      throw new Error("Invalid skill index");
    }
    for (const { relPath, name } of index.skills) {
      if (typeof relPath !== "string" || typeof name !== "string" || !name) {
        throw new Error("Invalid skill identity");
      }
      ids.add(`${owner}/${repo}::${relPath}::${name}`);
    }
  }
  return ids;
}

export function runWeeklyScan({
  root = process.cwd(),
  read = readSkills,
  utc = () => new Date(),
  clock = () => performance.now(),
  scan = () => spawnSync("bash", ["-c", "npm run preindex"], { stdio: "inherit" }),
} = {}) {
  let before = null;
  try {
    if (read !== readSkills || existsSync(join(root, indexDir))) before = read(root);
  } catch {
    // A broken baseline does not prevent collection; novelty is unknown.
  }
  const startedAt = utc().toISOString();
  const started = clock();
  let result;
  try {
    result = scan();
  } catch {
    result = null;
  }
  const durationMs = Math.max(0, Math.round(clock() - started));
  const finishedAt = utc().toISOString();
  const exitCode = result?.status ?? 1;
  let after = null;
  if (exitCode === 0) {
    try {
      after = read(root, { requireAll: true });
    } catch {
      // Incomplete or malformed output must not be mistaken for zero items.
    }
  }
  const countNew = before && after
    ? [...after].filter((id) => !before.has(id)).length
    : null;
  return { exitCode, record: {
    schema_version: 1,
    source: "asm",
    scanner: "weekly-content-refresh/preindex",
    status: exitCode === 0 ? "success" : "failed",
    started_at: startedAt,
    finished_at: finishedAt,
    duration_ms: durationMs,
    new_items: countNew,
    total_items: after?.size ?? null,
  } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const output = process.argv[2];
  if (!output) throw new Error("Usage: node scripts/record-weekly-scan.mjs <receipt.json>");
  const { exitCode, record } = runWeeklyScan();
  writeFileSync(output, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
  process.exitCode = exitCode;
}
