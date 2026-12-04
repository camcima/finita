#!/usr/bin/env node
// Prints the CHANGELOG.md section for one version, without its heading.
// Used as release-it's github.releaseNotes command when a release ships a
// hand-curated changelog entry (see CONTRIBUTING.md, "Curated changelog
// entries"). Exits non-zero if the section is missing or empty, so the
// release stops instead of publishing empty notes.
//
// usage: node scripts/release-notes.mjs <version> [changelog-path]
import { readFileSync } from "node:fs";

const [version, changelogPath] = process.argv.slice(2);
if (!version) {
  console.error(
    "usage: node scripts/release-notes.mjs <version> [changelog-path]",
  );
  process.exit(1);
}

const source = changelogPath ?? new URL("../CHANGELOG.md", import.meta.url);
const lines = readFileSync(source, "utf8").split(/\r?\n/);

// A version heading is "## [1.2.3](compare-url) (date)" as generated, or
// "## 1.2.3 (date)" for the first release. Any other level-2 heading ends
// the section, bracketed or not; "### Features" and deeper do not.
const isLevel2 = (line) => line.startsWith("## ");
const isVersionHeading = (line) => {
  if (!isLevel2(line)) return false;
  const rest = line.slice(3);
  const bare = rest.startsWith("[") ? rest.slice(1) : rest;
  return (
    bare.startsWith(version) &&
    /^(?:$|[\]\s(])/.test(bare.slice(version.length))
  );
};

const start = lines.findIndex(isVersionHeading);
if (start === -1) {
  console.error(`CHANGELOG.md has no section for version ${version}`);
  process.exit(1);
}
let end = lines.findIndex((line, i) => i > start && isLevel2(line));
if (end === -1) end = lines.length;

const notes = lines
  .slice(start + 1, end)
  .join("\n")
  .trim();
if (!notes) {
  console.error(`CHANGELOG.md section for version ${version} is empty`);
  process.exit(1);
}
console.log(notes);
