#!/usr/bin/env node
// Prints the CHANGELOG.md section for one version, without its heading.
// Used as release-it's github.releaseNotes command when a release ships a
// hand-curated changelog entry (see CONTRIBUTING.md, "Curated changelog
// entries"). Exits non-zero if the section is missing or empty, so the
// release stops instead of publishing empty notes.
import { readFileSync } from "node:fs";

const version = process.argv[2];
if (!version) {
  console.error("usage: node scripts/release-notes.mjs <version>");
  process.exit(1);
}

const lines = readFileSync(
  new URL("../CHANGELOG.md", import.meta.url),
  "utf8",
).split(/\r?\n/);
const heading = `## [${version}]`;
const start = lines.findIndex((line) => line.startsWith(heading));
if (start === -1) {
  console.error(`CHANGELOG.md has no "${heading}" section`);
  process.exit(1);
}
let end = lines.findIndex((line, i) => i > start && line.startsWith("## ["));
if (end === -1) end = lines.length;

const notes = lines
  .slice(start + 1, end)
  .join("\n")
  .trim();
if (!notes) {
  console.error(`CHANGELOG.md section "${heading}" is empty`);
  process.exit(1);
}
console.log(notes);
