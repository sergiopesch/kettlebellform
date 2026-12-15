// Verify vocabulary against a local copy of the pinned class map. No model,
// training data or Python packages are required. See docs/segment-families.md.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { segmentFamilies, segmentMembers } from "../src/lib/segmentFamilies.ts";
import { loadStudy } from "./load-study.mjs";

assert(process.argv[2], "Usage: node scripts/check-segment-families.mjs /path/to/map_to_binary.py");
const source = (await readFile(process.argv[2], "utf8")).replaceAll("\r\n", "\n");
assert.equal(
  createHash("sha256").update(source).digest("hex"),
  "ee19259dacd4d52d424849b8bac44a5a5d41c895426bf7c048c69203a1a3777d",
  "Expected the class map from TotalSegmentator commit 88060518. See docs/segment-families.md."
);

// Read only the first dictionary literal, without importing or executing the source.
const parseLabels = `
import ast, json, sys
assignment = ast.parse(sys.stdin.read()).body[0]
assert isinstance(assignment, ast.Assign) and assignment.targets[0].id == "class_map"
print(json.dumps(ast.literal_eval(assignment.value)))
`;
const labels = JSON.parse(execFileSync("python3", ["-c", parseLabels], { input: source, encoding: "utf8" }));
const { atlas } = await loadStudy();
const names = new Set(atlas.catalog.map(({ name }) => name));
const keys = new Map();
const mapped = new Set();
const tasks = new Map();

for (const name of names) {
  for (const { task, key } of segmentFamilies(name)) {
    assert(Object.values(labels[task]).includes(key), "Unknown class " + task + "/" + key);
    if (keys.has(key)) assert.equal(keys.get(key), task, "Ambiguous class " + key);
    keys.set(key, task);
    mapped.add(name);
    const row = tasks.get(task) ?? { classes: new Set(), structures: new Set() };
    row.classes.add(key);
    row.structures.add(name);
    tasks.set(task, row);
    assert(segmentMembers(key).includes(name), "Missing reverse lookup for " + name);
  }
}
for (const key of keys.keys()) {
  for (const member of segmentMembers(key)) {
    assert(names.has(member), "Unknown atlas member " + member);
  }
}

console.table(
  Array.from(tasks, ([task, row]) => ({
    task,
    classes: row.classes.size,
    structures: row.structures.size
  })).sort((a, b) => a.task.localeCompare(b.task))
);
console.log(
  `Verified ${keys.size} classes in ${tasks.size} tasks for ${mapped.size} unique atlas structures.`
);
