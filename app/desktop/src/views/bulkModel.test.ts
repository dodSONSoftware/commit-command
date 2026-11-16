import { expect, it } from "vitest";
import {
  bulkDefaults,
  bulkFiles,
  bulkReadiness,
  included,
  needsBulkRecovery,
  validBulkExclusion,
} from "./bulkModel";
import { fixtureEntry } from "../testdata";
it("uses working content for mixed changes and staged content in staged-only mode", () => {
  const e = fixtureEntry("a", "alpha");
  expect(bulkFiles(e, bulkDefaults, [e])[0].source).toBe("working_tree");
  expect(
    bulkFiles(e, { ...bulkDefaults, mode: "index_only" }, [e])[0].source,
  ).toBe("index");
  const file = bulkFiles(e, bulkDefaults, [e])[0];
  expect(included(file.paths, { ...bulkDefaults, excluded: file.paths })).toBe(
    false,
  );
  expect(
    bulkReadiness(e, { ...bulkDefaults, excluded: file.paths }, "message", [e])
      .ready,
  ).toBe(false);
});
it("does not implicitly include nested repositories and recognizes observed changed submodule references", () => {
  const parent = fixtureEntry("a", "parent");
  const child = fixtureEntry("b", "parent/child");
  parent.status!.changes = [
    {
      ...parent.status!.changes[0],
      path: { encoding: "utf8", value: "child/" },
      index: "?",
      worktree: "?",
    },
  ];
  expect(bulkFiles(parent, bulkDefaults, [parent, child])).toHaveLength(0);
  parent.status!.index_gitlinks = [
    {
      path: { encoding: "utf8", value: "child" },
      oid: { format: "sha1", hex: "2".repeat(40) },
    },
  ];
  expect(bulkFiles(parent, bulkDefaults, [parent, child])).toMatchObject([
    { submodule: true, source: "working_tree" },
  ]);
});
it("keeps rename source and destination inclusion linked", () => {
  const e = fixtureEntry("a", "alpha");
  e.status!.changes[0].original_path = { encoding: "utf8", value: "old.txt" };
  e.status!.changes[0].index = "R";
  const file = bulkFiles(e, bulkDefaults, [e])[0];
  expect(file.paths).toHaveLength(2);
  expect(
    included(file.paths, { ...bulkDefaults, excluded: [file.paths[0]] }),
  ).toBe(false);
});
it("treats prepublication and uncertain outcomes differently for safe retry selection", () => {
  const base = {
    operation_id: "one",
    published: false,
    index_reconciled: false,
    post_processing: [],
  };
  expect(needsBulkRecovery({ ...base, phase: "blocked" })).toBe(false);
  for (const phase of [
    "uncertain_outcome",
    "publication_pending",
    "published_needs_reconciliation",
  ] as const)
    expect(needsBulkRecovery({ ...base, phase })).toBe(true);
  expect(
    needsBulkRecovery({
      ...base,
      phase: "complete",
      published: true,
      index_reconciled: true,
    }),
  ).toBe(false);
});
it("validates manual relative exclusions without changing meaningful spaces", () => {
  expect(validBulkExclusion(" modules/child ")).toBe(true);
  for (const path of [
    "",
    "/absolute",
    "../parent",
    "a/../b",
    "a//b",
    ".git/config",
    "a\\b",
    "a\0b",
  ])
    expect(validBulkExclusion(path)).toBe(false);
});
