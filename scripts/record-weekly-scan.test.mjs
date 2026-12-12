import assert from "node:assert/strict";
import { test } from "node:test";
import { readSkills, runWeeklyScan } from "./record-weekly-scan.mjs";

test("uses catalogue identities and excludes disabled repositories", () => {
  const fixture = {
    "data/skill-index-resources.json": { repos: [
      { owner: "o", repo: "r", enabled: true },
      { owner: "o", repo: "inactive", enabled: false },
    ] },
    "data/skill-index/o_r.json": { owner: "o", repo: "r", skills: [
      { relPath: "a", name: "skill" },
      { relPath: "b", name: "skill" },
      { relPath: "b", name: "skill" },
    ] },
  };
  const read = (path) => {
    if (!(path in fixture)) throw Object.assign(new Error("Missing index"), { code: "ENOENT" });
    return JSON.stringify(fixture[path]);
  };
  assert.deepEqual([...readSkills(".", { read, requireAll: true })], ["o/r::a::skill", "o/r::b::skill"]);
  delete fixture["data/skill-index/o_r.json"];
  assert.equal(readSkills(".", { read }).size, 0);
  assert.throws(() => readSkills(".", { read, requireAll: true }), /Missing index/);
});

function metrics(status, before, after) {
  const times = [100.2, 154.4];
  return runWeeklyScan({
    utc: () => new Date("2026-12-12T13:00:00Z"),
    clock: () => times.shift(),
    scan: () => ({ status }),
    read: (_root, options) => {
      const ids = options ? after : before;
      if (!ids) throw new Error("Invalid data");
      return new Set(ids);
    },
  });
}

test("counts new IDs despite equal cardinality and measures scan duration", () => {
  const { exitCode, record } = metrics(0, ["a", "b"], ["b", "c"]);
  assert.equal(exitCode, 0);
  assert.deepEqual([record.duration_ms, record.new_items, record.total_items], [54, 1, 2]);
});

test("an empty verified snapshot has zero items", () => {
  const { record } = metrics(0, ["a"], []);
  assert.deepEqual([record.new_items, record.total_items], [0, 0]);
});

test("a failed scan preserves the exit status and does not count stale data", () => {
  const { exitCode, record } = metrics(13, ["a"], ["a", "b"]);
  assert.equal(exitCode, 13);
  assert.deepEqual([record.status, record.new_items, record.total_items], ["failed", null, null]);
});

test("unavailable measurements are null, independently of the scan exit status", () => {
  const noBase = metrics(0, null, ["a"]).record;
  assert.deepEqual([noBase.new_items, noBase.total_items], [null, 1]);
  const noAfter = metrics(0, ["a"], null).record;
  assert.deepEqual([noAfter.new_items, noAfter.total_items], [null, null]);
});
