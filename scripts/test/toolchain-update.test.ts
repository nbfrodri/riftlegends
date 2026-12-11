import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";

const script = join(import.meta.dirname, "../toolchain-update.mjs");
const dirs: string[] = [];

function repo(node: string, pnpm: string) {
	const dir = mkdtempSync(join(tmpdir(), "rift-toolchain-"));
	dirs.push(dir);
	writeFileSync(
		join(dir, "mise.toml"),
		`[tools]\nnode = "${node}"\npnpm = "${pnpm}"\n`,
	);
	writeFileSync(
		join(dir, "package.json"),
		`{\n\t"name": "x",\n\t"packageManager": "pnpm@${pnpm}",\n\t"private": true\n}\n`,
	);
	return dir;
}

function run(dir: string, node: string, pnpm: string) {
	return spawnSync(
		process.execPath,
		[script, "--root", dir, "--node", node, "--pnpm", pnpm],
		{ encoding: "utf8" },
	);
}

const read = (dir: string, file: string) =>
	readFileSync(join(dir, file), "utf8");

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

test("bumps Node and pnpm to newer patches and minors of their major", () => {
	const dir = repo("26.13.1", "12.22.0");
	const result = run(dir, "26.15.0", "12.28.0");
	expect(result.status).toBe(0);
	expect(read(dir, "mise.toml")).toBe(
		'[tools]\nnode = "26.15.0"\npnpm = "12.28.0"\n',
	);
	expect(read(dir, "package.json")).toContain(
		'"packageManager": "pnpm@12.28.0"',
	);
	expect(result.stdout).toBe(
		"Node 26.13.1 -> 26.15.0\npnpm 12.22.0 -> 12.28.0\n",
	);
});

test("changes nothing when both are already the latest", () => {
	const dir = repo("26.15.0", "12.28.0");
	const before = [read(dir, "mise.toml"), read(dir, "package.json")];
	const result = run(dir, "26.15.0", "12.28.0");
	expect(result.status).toBe(0);
	expect(result.stdout).toBe("");
	expect([read(dir, "mise.toml"), read(dir, "package.json")]).toEqual(before);
});

test("bumps only the tool that has a newer version", () => {
	const dir = repo("26.15.0", "12.22.0");
	const result = run(dir, "26.15.0", "12.22.1");
	expect(result.stdout).toBe("pnpm 12.22.0 -> 12.22.1\n");
	expect(read(dir, "mise.toml")).toContain('node = "26.15.0"');
});

test("compares versions as numbers, not text", () => {
	const dir = repo("26.9.0", "12.9.9");
	const result = run(dir, "26.10.0", "12.10.0");
	expect(result.stdout).toBe(
		"Node 26.9.0 -> 26.10.0\npnpm 12.9.9 -> 12.10.0\n",
	);
});

test("never goes down a version", () => {
	const dir = repo("26.15.0", "12.28.0");
	const result = run(dir, "26.14.2", "12.27.0");
	expect(result.stdout).toBe("");
	expect(read(dir, "mise.toml")).toContain('node = "26.15.0"');
});

test("never jumps to another major", () => {
	const dir = repo("26.15.0", "12.28.0");
	const result = run(dir, "27.0.0", "13.0.0");
	expect(result.status).toBe(0);
	expect(result.stdout).toBe("");
	expect(read(dir, "package.json")).toContain("pnpm@12.28.0");
});

test("fails on a version that is not major.minor.patch", () => {
	const dir = repo("26.15.0", "12.28.0");
	const result = run(dir, "26.16.0-rc.1", "12.28.0");
	expect(result.status).not.toBe(0);
	expect(result.stderr).toContain("26.16.0-rc.1");
});

test("fails when package.json and mise.toml pin different pnpm versions", () => {
	const dir = repo("26.15.0", "12.28.0");
	writeFileSync(
		join(dir, "package.json"),
		'{\n\t"packageManager": "pnpm@12.27.0"\n}\n',
	);
	const result = run(dir, "26.15.0", "12.29.0");
	expect(result.status).not.toBe(0);
	expect(result.stderr).toContain("12.27.0");
});
