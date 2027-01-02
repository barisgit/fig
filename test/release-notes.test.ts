import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prepareChangelog, prepareVersionSource } from "../build/release.ts";
import {
	extractReleaseNotes,
	formatReleaseBody,
	parseTag,
	previousTag,
} from "../build/release-notes.ts";

const SAMPLE_CHANGELOG = `# Changelog

## Unreleased

- First change.
- Second change.

## v0.27.0

- Old feature.

## v0.26.1

- Earlier fix.
`;

describe("parseTag", () => {
	test("normalises tags with or without leading v and rejects invalid semver", () => {
		expect(parseTag("v0.28.0")).toEqual({ tag: "v0.28.0", version: "0.28.0" });
		expect(parseTag("0.28.0-rc.1")).toEqual({ tag: "v0.28.0-rc.1", version: "0.28.0-rc.1" });
		expect(() => parseTag("v0.28")).toThrow(/semver tag/);
		expect(() => parseTag("latest")).toThrow(/semver tag/);
	});
});

describe("extractReleaseNotes", () => {
	test("extracts the exact section for a release tag", () => {
		expect(extractReleaseNotes(SAMPLE_CHANGELOG, "v0.27.0")).toBe("- Old feature.");
		expect(extractReleaseNotes(SAMPLE_CHANGELOG, "0.26.1")).toBe("- Earlier fix.");
	});

	test("reads the real repository CHANGELOG.md for v0.27.0", () => {
		const real = readFileSync(join(import.meta.dir, "..", "CHANGELOG.md"), "utf8");
		const notes = extractReleaseNotes(real, "v0.27.0");
		expect(notes).toContain("Text, tables and folds share their edges");
		expect(notes).not.toContain("## v0.26.1");
	});

	test("throws on missing or empty sections", () => {
		expect(() => extractReleaseNotes(SAMPLE_CHANGELOG, "v0.99.0")).toThrow(/no "## v0\.99\.0"/);
		expect(() =>
			extractReleaseNotes("# Changelog\n\n## v0.28.0\n\n## v0.27.0\n- x\n", "v0.28.0"),
		).toThrow(/is empty/);
	});
});

describe("formatReleaseBody", () => {
	test("combines curated notes, the pinned install snippet and the comparison with the release before", () => {
		const previous = previousTag(SAMPLE_CHANGELOG, "v0.27.0");
		expect(previous).toBe("v0.26.1");
		const body = formatReleaseBody("v0.27.0", "- Old feature.", previous);
		expect(body).toStartWith("- Old feature.\n\n### Install");
		expect(body).toContain("bun add -g github:barisgit/fig#v0.27.0");
		expect(body).toContain("npx skills add barisgit/fig#v0.27.0 --skill fig --global -y");
		expect(body).toContain("caplet add github:barisgit/fig@fig --pin v0.27.0 --scope user");
		expect(body).toEndWith("(https://github.com/barisgit/fig/compare/v0.26.1...v0.27.0)");
	});

	test("leaves the comparison out of the first release", () => {
		expect(previousTag(SAMPLE_CHANGELOG, "v0.26.1")).toBeUndefined();
		expect(formatReleaseBody("v0.26.1", "- Earlier fix.")).toEndWith("```");
	});
});

describe("prepareChangelog & prepareVersionSource", () => {
	test("renames Unreleased to the release tag and updates VERSION", () => {
		const next = prepareChangelog(SAMPLE_CHANGELOG, "0.28.0");
		expect(next).toContain("## v0.28.0\n\n- First change.");
		expect(next).not.toContain("## Unreleased");
		expect(extractReleaseNotes(next, "v0.28.0")).toBe("- First change.\n- Second change.");

		const paths = 'export const VERSION = "0.27.0-dev";\n';
		expect(prepareVersionSource(paths, "v0.28.0")).toBe('export const VERSION = "0.28.0";\n');
	});

	test("refuses empty Unreleased or duplicate tag", () => {
		expect(() =>
			prepareChangelog("# Changelog\n\n## Unreleased\n\n## v0.27.0\n- x\n", "v0.28.0"),
		).toThrow(/no "- " entries/);
		expect(() => prepareChangelog(SAMPLE_CHANGELOG, "v0.27.0")).toThrow(/already has/);
	});
});
