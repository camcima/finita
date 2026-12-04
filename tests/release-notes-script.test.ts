import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = new URL("../scripts/release-notes.mjs", import.meta.url)
  .pathname;

const changelog = [
  "# Changelog",
  "",
  "## [2.0.0](https://example.test/compare/v1.0.0...v2.0.0) (2026-03-25)",
  "",
  "### Features",
  "",
  "* second",
  "",
  "## 1.0.0 (2026-03-20)",
  "",
  "* first",
  "",
].join("\n");

const run = (version: string) => {
  const dir = mkdtempSync(join(tmpdir(), "finita-notes-"));
  const file = join(dir, "CHANGELOG.md");
  writeFileSync(file, changelog);
  return execFileSync("node", [script, version, file], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
};

describe("scripts/release-notes.mjs", () => {
  it("stops at an unbracketed level-2 heading", () => {
    const out = run("2.0.0");
    expect(out).toContain("* second");
    expect(out).not.toContain("first");
    expect(out).toContain("### Features");
  });

  it("finds an unbracketed version heading", () => {
    expect(run("1.0.0").trim()).toBe("* first");
  });

  it("does not match a version that only shares a prefix", () => {
    expect(() => run("2.0")).toThrow();
  });

  it("fails for a missing version", () => {
    expect(() => run("9.9.9")).toThrow();
  });
});
