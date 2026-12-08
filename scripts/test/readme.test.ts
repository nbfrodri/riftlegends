import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));
const readme = readFileSync(join(root, "README.md"), "utf8");

// The README shows the game with real-content screenshots (#1177). They carry
// Riot assets, so they are GitHub attachments, never files of the repo.
const targets = (pattern: RegExp) =>
	[...readme.matchAll(pattern)].map((match) => match[1] ?? "");
const isLocal = (target: string) => !/^([a-z][a-z0-9+.-]*:|#)/i.test(target);

test("every relative link and image of the README resolves to a file", () => {
	const found = [
		...targets(/\]\(([^)\s]+)\)/g),
		...targets(/<(?:img|a)\b[^>]*\b(?:src|href)="([^"]+)"/g),
	].filter(isLocal);
	expect(found.length).toBeGreaterThan(0);
	const missing = found.filter(
		(target) =>
			!existsSync(join(root, dirname("README.md"), target.split("#")[0] ?? "")),
	);
	expect(missing).toEqual([]);
});

test("the README has no middle dot, badges included", () => {
	expect(readme).not.toContain("·");
	expect(readme).not.toContain("%C2%B7");
});

test("the screenshots are not in the repo", () => {
	const tracked = execFileSync("git", ["ls-files"], {
		cwd: root,
		encoding: "utf8",
	})
		.split("\n")
		.filter((path) => /^(docs|design)\/.*screenshot|readme-shots/i.test(path))
		.filter((path) => /\.(png|webp|jpe?g)$/i.test(path));
	expect(tracked).toEqual([]);
	// Attachments or placeholders, never a local picture of the game.
	const images = targets(/<img\b[^>]*\bsrc="([^"]+)"/g);
	const gallery = images.filter((src) => src.includes("user-attachments"));
	expect(gallery).toHaveLength(6);
});
