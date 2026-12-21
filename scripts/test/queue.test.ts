// Tests for the merge queue (scripts/ship.sh and scripts/queue.sh) with real
// git repositories in a temporary folder, a fake `gh` (fake-gh.sh) and a
// `sleep` that returns at once (#921, #977).
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const scripts = join(import.meta.dirname, "..");
const shots = "apps/desktop/e2e/visual/__screenshots__";
const sandboxes: string[] = [];

afterEach(async () => {
	for (const dir of sandboxes.splice(0)) {
		// On Windows, main-ci.sh runs on in its own session and may still hold
		// the sandbox: retry, then leave it to the system's temp cleanup.
		await rm(dir, {
			recursive: true,
			force: true,
			maxRetries: 3,
			retryDelay: 200,
		}).catch(() => {});
	}
});

function sandbox() {
	const dir = mkdtempSync(join(tmpdir(), "rift-queue-"));
	sandboxes.push(dir);
	const bin = join(dir, "bin");
	const fake = join(dir, "fake");
	const tmp = join(dir, "rift-tmp");
	const root = join(dir, "root");
	for (const d of [bin, fake, tmp]) mkdirSync(d);
	copyFileSync(join(scripts, "test/fake-gh.sh"), join(bin, "gh"));
	// `sleep` returns at once as a shell function: Git Bash on Windows puts its
	// own /usr/bin ahead of PATH, so a fake `sleep` in `bin` would never run.
	const fastSleep = join(dir, "fast-sleep.sh");
	writeFileSync(fastSleep, "sleep() { :; }\n");
	chmodSync(join(bin, "gh"), 0o755);
	const env: NodeJS.ProcessEnv = {
		...process.env,
		PATH: `${bin}:${process.env.PATH}`,
		BASH_ENV: fastSleep.replaceAll("\\", "/"),
		FAKE: fake,
		// main-ci.sh runs on after its test, and with no-op sleeps its waits are
		// busy loops: every sandbox bounds them, or they slow the tests that
		// follow, which on Windows reach the time limit (#1122).
		RIFT_WAIT_MAX_TRIES: "8",
		RIFT_TMP: tmp,
		HOME: dir,
		GIT_CONFIG_GLOBAL: "/dev/null",
		GIT_CONFIG_NOSYSTEM: "1",
		GIT_AUTHOR_NAME: "Test",
		GIT_AUTHOR_EMAIL: "test@example.com",
		GIT_COMMITTER_NAME: "Test",
		GIT_COMMITTER_EMAIL: "test@example.com",
	};
	const git = (cwd: string, ...args: string[]) => {
		const r = spawnSync("git", args, { cwd, env, encoding: "utf8" });
		if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
		return r.stdout.trim();
	};
	const commit = (cwd: string, files: Record<string, string>, msg: string) => {
		for (const [file, text] of Object.entries(files)) {
			mkdirSync(join(cwd, file, ".."), { recursive: true });
			writeFileSync(join(cwd, file), text);
		}
		git(cwd, "add", "-A");
		git(cwd, "commit", "-qm", msg);
	};
	git(dir, "init", "-q", "--bare", "-b", "main", "origin.git");
	git(dir, "clone", "-q", join(dir, "origin.git"), "root");
	mkdirSync(join(root, "scripts"));
	for (const s of [
		"ship.sh",
		"queue.sh",
		"main-ci.sh",
		"queue-lib.sh",
		"merge-locale.mjs",
		"dedupe-decisions.mjs",
	]) {
		copyFileSync(join(scripts, s), join(root, "scripts", s));
	}
	commit(root, { "a.txt": "base\n", [`${shots}/one.png`]: "png\n" }, "init");
	git(root, "push", "-q", "origin", "main");

	/** Creates a worktree with branch `br` from `from` and pushes it. */
	const branch = (pr: number, br: string, from = "origin/main") => {
		const wt = join(dir, `wt-${pr}`);
		git(root, "worktree", "add", "-q", "-b", br, wt, from);
		return wt;
	};
	const run = (file: string, args: string[], timeout = 30_000) =>
		spawnSync("bash", [join(root, "scripts", file), ...args], {
			cwd: root,
			env,
			encoding: "utf8",
			timeout,
		});
	const setFake = (file: string, text: string) =>
		writeFileSync(join(fake, file), text);
	const calls = () =>
		existsSync(join(fake, "calls.log"))
			? readFileSync(join(fake, "calls.log"), "utf8")
			: "";
	const status = (pr: number) => join(tmp, `mainci-${pr}.status`);
	/** Waits for main's CI status of a PR, written in the background. */
	const waitStatus = (pr: number) =>
		// main-ci.sh writes the status whole (temporary file and rename), so once
		// it exists it is complete. Up to 30 s: Windows starts it slowly.
		vi.waitFor(() => readFileSync(status(pr), "utf8").trim(), {
			timeout: 30_000,
			interval: 50,
		});
	return {
		dir,
		root,
		tmp,
		env,
		git,
		commit,
		branch,
		run,
		setFake,
		calls,
		status,
		waitStatus,
	};
}

const runUrl = "https://github.com/o/r/actions/runs/555\n";

describe("ship.sh", () => {
	function shipOne(t: ReturnType<typeof sandbox>) {
		const wt = t.branch(1, "feat/1-x");
		t.commit(wt, { "b.txt": "b\n" }, "feat: b");
		t.git(wt, "push", "-q", "-u", "origin", "feat/1-x");
		return t.run("ship.sh", ["1", "feat/1-x", wt]);
	}

	for (const attempt of [1, 2, 3]) {
		it(`stops on rejected push ${attempt}`, () => {
			const t = sandbox();
			t.setFake("dispatch.out", runUrl);
			if (attempt === 3) t.setFake("checks.seq", `${"0\n".repeat(8)}1\n`);
			const wt = t.branch(1, "feat/1-x");
			t.commit(wt, { "b.txt": "b\n" }, "feat: b");
			const hook = join(t.root, ".git/hooks/pre-push");
			writeFileSync(
				hook,
				`#!/bin/sh
echo push >>"$FAKE/pushes"
if [ "$(wc -l <"$FAKE/pushes")" -eq ${attempt} ]; then
	echo rejected >&2
	exit 1
fi
`,
			);
			chmodSync(hook, 0o755);
			const r = t.run("ship.sh", ["1", "feat/1-x", wt]);
			expect(r.stderr).toContain("rejected");
			expect(t.calls()).not.toContain("pr merge");
			expect(t.calls()).not.toContain(
				attempt === 1 ? "workflow run" : "pr checks",
			);
			expect(r.status).toBe(1);
			expect(existsSync(wt)).toBe(true);
		});
	}

	for (const mode of ["failed", "empty"]) {
		it(`stops on ${mode} download`, () => {
			const t = sandbox();
			t.setFake("dispatch.out", runUrl);
			t.setFake(mode, "");
			const r = shipOne(t);
			expect(t.calls()).toContain("run download 555");
			expect(t.calls()).not.toContain("pr merge");
			expect(t.calls()).not.toContain("pr view");
			expect(r.status).toBe(1);
		});
	}

	it("takes the captures run id from the output of gh workflow run", () => {
		const t = sandbox();
		t.setFake("dispatch.out", runUrl);
		const r = shipOne(t);
		expect(r.stdout).toContain("1 MERGED");
		expect(t.calls()).toContain("run download 555");
	});

	it("waits for a captures run listed late and skips the previous one", () => {
		const t = sandbox();
		t.setFake("vis.seq", "100\n100\n100\n200\n");
		const r = shipOne(t);
		expect(r.stdout).toContain("1 MERGED");
		expect(t.calls()).toContain("run download 200");
	});

	it("fails with a message when the captures run never appears", () => {
		const t = sandbox();
		t.env.RIFT_WAIT_MAX_TRIES = "3";
		t.setFake("vis.seq", "\n");
		const r = shipOne(t);
		expect(r.error).toBeUndefined();
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("1 no captures run");
		const lists = t.calls().match(/run list --workflow visual-baselines/g);
		// One list before the dispatch plus one per try.
		expect(lists?.length).toBe(4);
		expect(t.calls()).not.toContain("pr merge");
	});

	it("checks main's CI in the background and records the result", async () => {
		const t = sandbox();
		t.setFake("dispatch.out", runUrl);
		t.setFake("ci.seq", "\n\n777\n");
		t.setFake("conclusion.777", "failure\n");
		const r = shipOne(t);
		expect(r.status).toBe(0);
		expect(r.stdout).toContain("1 main CI checked in background");
		expect(await t.waitStatus(1)).toBe("1 main CI failure (777)");
	});

	it("records a missing main CI run instead of waiting forever", async () => {
		const t = sandbox();
		t.setFake("dispatch.out", runUrl);
		t.setFake("ci.seq", "\n");
		t.env.RIFT_WAIT_MAX_TRIES = "3";
		shipOne(t);
		expect(await t.waitStatus(1)).toMatch(/^1 main CI missing/);
		expect(t.calls().match(/run list --workflow ci.yml/g)).toHaveLength(3);
	});

	it("drops an old main CI status of the same PR when it starts", () => {
		const t = sandbox();
		writeFileSync(t.status(1), "1 main CI failure (1)\n");
		t.setFake("dispatch.out", runUrl);
		t.setFake("conclusion.555", "failure\n");
		const r = shipOne(t);
		expect(r.stdout).toContain("1 baselines failed 555");
		expect(existsSync(t.status(1))).toBe(false);
	});

	it("pushes an empty commit when the PR reports no CI checks", () => {
		const t = sandbox();
		// Waits for more tries than the sandbox's cap.
		t.env.RIFT_WAIT_MAX_TRIES = "120";
		t.setFake("dispatch.out", runUrl);
		t.setFake("checks.seq", `${"0\n".repeat(30)}1\n`);
		const r = shipOne(t);
		expect(r.stdout).toContain("1 no CI checks: pushed an empty commit");
		expect(r.stdout).toContain("1 MERGED");
		const log = t.git(t.root, "log", "--format=%s", "origin/feat/1-x");
		expect(log.split("\n")[0]).toBe("ci: retrigger checks");
	});

	it("stops when the PR still reports no CI checks after the empty commit", () => {
		const t = sandbox();
		t.setFake("dispatch.out", runUrl);
		t.setFake("checks.seq", "0\n");
		const r = shipOne(t);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("1 no CI checks");
		expect(t.calls()).not.toContain("pr merge");
	});

	it("retries gh calls after a transient network error", () => {
		const t = sandbox();
		t.setFake("dispatch.out", runUrl);
		t.setFake("netfail", "3");
		const r = shipOne(t);
		expect(r.stdout).toContain("1 MERGED");
	});

	it("reports a PR whose changes are already in main and does not merge it", () => {
		const t = sandbox();
		const wt = t.branch(1, "feat/1-x");
		t.commit(wt, { "a.txt": "x\n" }, "feat: x");
		t.git(wt, "push", "-q", "-u", "origin", "feat/1-x");
		t.commit(t.root, { "a.txt": "x\n", "c.txt": "c\n" }, "feat: x and c (#2)");
		t.git(t.root, "push", "-q", "origin", "main");
		const r = t.run("ship.sh", ["1", "feat/1-x", wt]);
		expect(r.status).toBe(3);
		expect(r.stdout).toContain("1 already in main");
		expect(t.calls()).not.toContain("pr merge");
		expect(t.calls()).not.toContain("workflow run");
	});

	it.skipIf(process.platform === "win32")(
		"main's CI check survives when the queue's process group is killed",
		async () => {
			const t = sandbox();
			// The check keeps waiting while the run is in progress.
			t.env.RIFT_WAIT_MAX_TRIES = "1440";
			t.setFake("dispatch.out", runUrl);
			t.setFake("ci.seq", "777\n");
			t.setFake("status.777", "in_progress\n");
			const wt = t.branch(1, "feat/1-x");
			t.commit(wt, { "b.txt": "b\n" }, "feat: b");
			t.git(wt, "push", "-q", "-u", "origin", "feat/1-x");
			// Job control gives ship.sh its own process group, killed a moment
			// after it exits, as when the queue stops at a later PR.
			const script = `set -m; bash scripts/ship.sh 1 feat/1-x '${wt}' & p=$!; wait $p; command sleep 0.5; kill -TERM -- -$p 2>/dev/null; exit 0`;
			const r = spawnSync("bash", ["-c", script], {
				cwd: t.root,
				env: t.env,
				encoding: "utf8",
				timeout: 30_000,
			});
			expect(r.stdout).toContain("1 main CI checked in background");
			await new Promise((done) => setTimeout(done, 300));
			t.setFake("status.777", "completed\n");
			expect(await t.waitStatus(1)).toBe("1 main CI success (777)");
		},
	);
});

describe("ship.sh merging main into a stacked branch", () => {
	/**
	 * Branch 2 is stacked on branch 1 (two commits on a.txt). Main then gets
	 * branch 1 as one squashed commit, so merging main conflicts on a.txt.
	 */
	function stacked(t: ReturnType<typeof sandbox>, mainText: string) {
		const wt1 = t.branch(1, "feat/1-a");
		t.commit(wt1, { "a.txt": "a1\n" }, "feat: a1");
		t.commit(wt1, { "a.txt": "a2\n" }, "feat: a2");
		const wt2 = t.branch(2, "feat/2-b", "feat/1-a");
		t.commit(wt2, { "a.txt": "b\n" }, "feat: b");
		t.git(wt2, "push", "-q", "-u", "origin", "feat/2-b");
		t.commit(t.root, { "a.txt": mainText }, "feat: a (#1)");
		t.git(t.root, "push", "-q", "origin", "main");
		t.setFake("dispatch.out", runUrl);
		return wt2;
	}

	it("keeps the branch's file when main's version is in the branch's history", () => {
		const t = sandbox();
		t.git(t.root, "config", "rerere.enabled", "true");
		const wt = stacked(t, "a2\n");
		const r = t.run("ship.sh", ["2", "feat/2-b", wt]);
		expect(r.stdout).toContain("2 kept branch: a.txt");
		expect(r.stdout).toContain("2 MERGED");
		expect(t.git(t.root, "show", "origin/feat/2-b:a.txt")).toBe("b");
		// rerere stays off: no resolution was recorded.
		const cache = join(t.root, ".git/rr-cache");
		expect(existsSync(cache) ? readdirSync(cache) : []).toEqual([]);
	});

	it("stops when main changed the file in a way the branch never had", () => {
		const t = sandbox();
		const wt = stacked(t, "main\n");
		const head = t.git(wt, "rev-parse", "HEAD");
		const r = t.run("ship.sh", ["2", "feat/2-b", wt]);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("2 CONFLICTS: a.txt");
		expect(t.git(wt, "rev-parse", "HEAD")).toBe(head);
		expect(t.git(wt, "status", "--porcelain")).toBe("");
	});

	it("stops when main's version only appears in history main already has", () => {
		const t = sandbox();
		t.commit(t.root, { "a.txt": "p\n" }, "feat: p (#5)");
		t.git(t.root, "push", "-q", "origin", "main");
		const wt = t.branch(3, "feat/3-c");
		t.commit(wt, { "a.txt": "c\n" }, "feat: c");
		t.git(wt, "push", "-q", "-u", "origin", "feat/3-c");
		t.commit(t.root, { "a.txt": "base\n" }, "revert: p (#6)");
		t.git(t.root, "push", "-q", "origin", "main");
		t.setFake("dispatch.out", runUrl);
		const r = t.run("ship.sh", ["3", "feat/3-c", wt]);
		expect(r.stdout).toContain("3 CONFLICTS: a.txt");
	});

	it("takes main's captures on conflict and carries on", () => {
		const t = sandbox();
		const wt = t.branch(4, "feat/4-d");
		t.commit(
			wt,
			{ [`${shots}/one.png`]: "branch\n", "d.txt": "d\n" },
			"feat: d",
		);
		t.git(wt, "push", "-q", "-u", "origin", "feat/4-d");
		t.commit(t.root, { [`${shots}/one.png`]: "main\n" }, "test: png (#7)");
		t.git(t.root, "push", "-q", "origin", "main");
		t.setFake("dispatch.out", runUrl);
		const r = t.run("ship.sh", ["4", "feat/4-d", wt]);
		expect(r.stdout).toContain("4 MERGED");
		expect(t.git(t.root, "show", `origin/feat/4-d:${shots}/one.png`)).toBe(
			"main",
		);
	});

	it("merges the final head of an already merged parent before main", () => {
		const t = sandbox();
		t.setFake("dispatch.out", runUrl);
		const wt1 = t.branch(1, "feat/1-a");
		t.commit(wt1, { "a.txt": "a1\n" }, "feat: a1");
		const wt2 = t.branch(2, "feat/2-b", "feat/1-a");
		t.commit(wt2, { "b.txt": "b\n" }, "feat: b");
		t.git(wt2, "push", "-q", "-u", "origin", "feat/2-b");
		// Review fix on the parent after the child forked.
		t.commit(wt1, { "a.txt": "a3\n" }, "fix: a3");
		t.git(wt1, "push", "-q", "-u", "origin", "feat/1-a");
		// An unrelated PR already merged: its head must not enter branch 2.
		const wt9 = t.branch(9, "feat/9-z");
		t.commit(wt9, { "z.txt": "z\n" }, "feat: z");
		t.git(wt9, "push", "-q", "-u", "origin", "feat/9-z");
		writeFileSync(
			join(t.tmp, "merged-heads"),
			`${t.git(wt9, "rev-parse", "HEAD")}\n`,
		);
		expect(t.run("ship.sh", ["1", "feat/1-a", wt1]).stdout).toContain(
			"1 MERGED",
		);
		// GitHub squashes branch 1 into main; another PR lands too.
		t.commit(t.root, { "a.txt": "a3\n" }, "feat: a (#1)");
		t.commit(t.root, { "m.txt": "m\n" }, "feat: m (#3)");
		t.git(t.root, "push", "-q", "origin", "main");
		const r = t.run("ship.sh", ["2", "feat/2-b", wt2]);
		expect(r.stdout).toContain("2 MERGED");
		expect(t.git(t.root, "show", "origin/feat/2-b:a.txt")).toBe("a3");
		expect(() => t.git(t.root, "show", "origin/feat/2-b:z.txt")).toThrow();
	});

	it("keeps both sides' keys when the locale catalogs conflict", () => {
		const t = sandbox();
		const es = "packages/i18n/locales/es.json";
		const json = (o: object) => `${JSON.stringify(o, null, "\t")}\n`;
		t.commit(t.root, { [es]: json({ a: "A" }) }, "feat: es");
		t.git(t.root, "push", "-q", "origin", "main");
		const wt1 = t.branch(1, "feat/1-a");
		t.commit(wt1, { [es]: json({ a: "A", b: "B" }) }, "feat: b");
		const wt2 = t.branch(2, "feat/2-c", "feat/1-a");
		t.commit(wt2, { [es]: json({ a: "A", b: "B", c: "C" }) }, "feat: c");
		t.git(wt2, "push", "-q", "-u", "origin", "feat/2-c");
		t.commit(t.root, { [es]: json({ a: "A2", b: "B", d: "D" }) }, "feat (#1)");
		t.git(t.root, "push", "-q", "origin", "main");
		t.setFake("dispatch.out", runUrl);
		const r = t.run("ship.sh", ["2", "feat/2-c", wt2]);
		expect(r.stdout).toContain("2 joined keys: packages/i18n/locales/es.json");
		expect(r.stdout).toContain("2 MERGED");
		const merged = JSON.parse(t.git(t.root, "show", `origin/feat/2-c:${es}`));
		expect(merged).toEqual({ a: "A2", b: "B", c: "C", d: "D" });
	});

	it("stops when both sides give the same locale key different texts", () => {
		const t = sandbox();
		const es = "packages/i18n/locales/es.json";
		const json = (o: object) => `${JSON.stringify(o, null, "\t")}\n`;
		t.commit(t.root, { [es]: json({ a: "A" }) }, "feat: es");
		t.git(t.root, "push", "-q", "origin", "main");
		const wt = t.branch(1, "feat/1-a");
		t.commit(wt, { [es]: json({ a: "A", b: "branch" }) }, "feat: b");
		t.git(wt, "push", "-q", "-u", "origin", "feat/1-a");
		t.commit(t.root, { [es]: json({ a: "A", b: "main" }) }, "feat: b (#2)");
		t.git(t.root, "push", "-q", "origin", "main");
		t.setFake("dispatch.out", runUrl);
		const r = t.run("ship.sh", ["1", "feat/1-a", wt]);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("1 CONFLICTS: packages/i18n/locales/es.json");
		expect(t.git(wt, "status", "--porcelain")).toBe("");
	});

	it("drops a decision row that the union merge repeats, keeping the first", () => {
		const t = sandbox();
		const log = "docs/decisions/a.md";
		const head = "| Fecha | Decisión | Fuente |\n| --- | --- | --- |\n";
		const r1 = "| 2026-12-01 | **Uno** | [x](x) |\n";
		const x = "| 2026-12-11 | **Dos** van juntos | [y](y) |\n";
		// The copy that reached main differs only in its final full stop.
		const xMain = "| 2026-12-11 | **Dos** van juntos. | [y](y) |\n";
		const z = "| 2026-12-12 | **Tres** | [z](z) |\n";
		const tail = "\n## Otra\n";
		t.commit(
			t.root,
			{
				".gitattributes": "docs/decisions/*.md merge=union\n",
				[log]: head + r1 + tail,
			},
			"docs: log",
		);
		t.git(t.root, "push", "-q", "origin", "main");
		const wt = t.branch(1, "feat/1-a");
		t.commit(wt, { [log]: head + r1 + x + tail }, "docs: dos");
		t.git(wt, "push", "-q", "-u", "origin", "feat/1-a");
		t.commit(t.root, { [log]: head + r1 + xMain + z + tail }, "docs (#2)");
		t.git(t.root, "push", "-q", "origin", "main");
		t.setFake("dispatch.out", runUrl);
		// Stand-in for decision-log.test.ts: a date and title may appear only once.
		t.env.RIFT_DECISIONS_CHECK =
			"! grep -o '^| [0-9-]* | [*][*][^*]*' docs/decisions/*.md | sort | uniq -d | grep -q .";
		const r = t.run("ship.sh", ["1", "feat/1-a", wt]);
		expect(r.stdout).toContain("1 dropped repeated decision rows");
		expect(r.stdout).toContain("1 MERGED");
		const merged = t.git(t.root, "show", `origin/feat/1-a:${log}`);
		expect(`${merged}\n`).toBe(head + r1 + x + z + tail);
	});

	it("stops, changing nothing, when both sides give one decision row different texts", () => {
		const t = sandbox();
		const log = "docs/decisions/a.md";
		const head = "| Fecha | Decisión | Fuente |\n| --- | --- | --- |\n";
		const row = (text: string) => `| 2026-12-11 | **Dos** ${text} | [y](y) |\n`;
		t.commit(
			t.root,
			{
				".gitattributes": "docs/decisions/*.md merge=union\n",
				[log]: head + row("base"),
			},
			"docs: log",
		);
		t.git(t.root, "push", "-q", "origin", "main");
		const wt = t.branch(1, "feat/1-a");
		t.commit(wt, { [log]: head + row("rama") }, "docs: dos");
		t.git(wt, "push", "-q", "-u", "origin", "feat/1-a");
		t.commit(t.root, { [log]: head + row("main") }, "docs (#2)");
		t.git(t.root, "push", "-q", "origin", "main");
		t.setFake("dispatch.out", runUrl);
		t.env.RIFT_DECISIONS_CHECK = "true";
		const r = t.run("ship.sh", ["1", "feat/1-a", wt]);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("1 decision rows differ");
		expect(t.calls()).not.toContain("workflow run");
		// The union merge is kept as it was, with both rows, for a human to pick.
		expect(t.git(wt, "status", "--porcelain")).toBe("");
		expect(`${t.git(wt, "show", `HEAD:${log}`)}\n`).toBe(
			head + row("rama") + row("main"),
		);
	});

	it("stops when the decision log check fails after merging main", () => {
		const t = sandbox();
		const log = "docs/decisions/a.md";
		t.commit(
			t.root,
			{
				".gitattributes": "docs/decisions/*.md merge=union\n",
				[log]: "| r1 | one |\n| r2 | two |\n",
			},
			"docs: log",
		);
		t.git(t.root, "push", "-q", "origin", "main");
		const wt = t.branch(1, "feat/1-a");
		t.commit(wt, { [log]: "| r1 | one |\n| r2 | two, branch |\n" }, "docs: r2");
		t.git(wt, "push", "-q", "-u", "origin", "feat/1-a");
		t.commit(
			t.root,
			{ [log]: "| r1 | one |\n| r2 | two, main |\n" },
			"docs (#2)",
		);
		t.git(t.root, "push", "-q", "origin", "main");
		t.setFake("dispatch.out", runUrl);
		// Stand-in for decision-log.test.ts: a row id may appear only once.
		t.env.RIFT_DECISIONS_CHECK =
			"! cut -d'|' -f2 docs/decisions/*.md | sort | uniq -d | grep -q .";
		const r = t.run("ship.sh", ["1", "feat/1-a", wt]);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("1 decision log check failed");
		expect(t.calls()).not.toContain("workflow run");
		expect(t.git(t.root, "rev-parse", "origin/feat/1-a")).not.toBe(
			t.git(wt, "rev-parse", "HEAD"),
		);
	});
});

describe("queue.sh", () => {
	/** queue.sh with a fake ship.sh that writes main's CI status after a delay. */
	function queue(t: ReturnType<typeof sandbox>) {
		const fakeShip = `#!/usr/bin/env bash
[ -f "$FAKE/included.$1" ] && { echo "$1 already in main"; exit 3; }
echo "$1 shipped; main CI known:$(cd "$RIFT_TMP" && ls mainci-*.status 2>/dev/null | sed 's/^mainci-/ /; s/.status$//' | tr -d '\n')"
touch "$FAKE/shipped.$1"
c=$(cat "$FAKE/mainci.$1" 2>/dev/null || echo success)
d=$(cat "$FAKE/delay.$1" 2>/dev/null || echo 0)
g=$(cat "$FAKE/gate.$1" 2>/dev/null)
# Written whole at once, as main-ci.sh does, so the queue never reads it half written.
f=$RIFT_TMP/mainci-$1.status
if [ "$d" = 0 ] && [ -z "$g" ]; then echo "$1 main CI $c (9)" > "$f"
else (
  # gate.N: this run ends only after PR N has shipped (or after 10 s, so a queue
  # that waited for it would fail the test instead of hanging).
  [ -n "$g" ] && for _ in $(seq 100); do [ -f "$FAKE/shipped.$g" ] && break; command -p sleep 0.1; done
  command -p sleep "$d"; echo "$1 main CI $c (9)" > "$f.part"; mv "$f.part" "$f"
) >/dev/null 2>&1 & fi
`;
		writeFileSync(join(t.root, "scripts/ship.sh"), fakeShip);
		return (...prs: number[]) =>
			t.run("queue.sh", [
				"0",
				...prs.map((pr) => `${pr} feat/${pr}-x ../wt-${pr}`),
			]);
	}

	it("stops before the next PR when main's CI of an earlier one is red", () => {
		const t = sandbox();
		const q = queue(t);
		t.setFake("mainci.1", "failure");
		const r = q(1, 2);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("STOP before 2");
		expect(r.stdout).toContain("1 main CI failure (9)");
		expect(r.stdout).not.toContain("2 shipped");
	});

	it("ships the next PR while main's CI of an earlier one is still running", () => {
		const t = sandbox();
		const q = queue(t);
		t.setFake("gate.1", "2");
		const r = q(1, 2);
		expect(r.status).toBe(0);
		expect(r.stdout).toMatch(/^2 shipped; main CI known:$/m);
		expect(r.stdout).toContain("1 main CI success (9)");
		expect(r.stdout.trim().split("\n").at(-1)).toBe("ALL-DONE");
	});

	it("waits for main's CI of every PR before ALL-DONE", () => {
		const t = sandbox();
		const q = queue(t);
		t.setFake("delay.1", "0.3");
		t.setFake("delay.2", "0.6");
		const r = q(1, 2);
		expect(r.status).toBe(0);
		expect(r.stdout).toContain("1 main CI success (9)");
		expect(r.stdout).toContain("2 main CI success (9)");
		expect(r.stdout.trim().split("\n").at(-1)).toBe("ALL-DONE");
	});

	it("fails at the end when main's CI of the last PR is red", () => {
		const t = sandbox();
		const q = queue(t);
		t.setFake("mainci.2", "failure");
		t.setFake("delay.2", "0.3");
		const r = q(1, 2);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("2 main CI failure (9)");
		expect(r.stdout).not.toContain("ALL-DONE");
	});

	it("stops when main CI lookup fails after retries", () => {
		const t = sandbox();
		t.setFake("netfail", "5");
		const r = queue(t)(1);
		expect(r.stderr).toContain("error connecting");
		expect(r.stdout).not.toContain("1 shipped");
		expect(r.stdout).toContain("STOP before 1");
		expect(r.status).toBe(1);
	});

	it("stops before the first PR when main's last CI run is red", () => {
		const t = sandbox();
		const q = queue(t);
		t.setFake("main.red", "main CI failure (42)\n");
		const r = q(1, 2);
		expect(r.status).not.toBe(0);
		expect(r.stdout).toContain("STOP before 1");
		expect(r.stdout).toContain("main CI failure (42)");
		expect(r.stdout).not.toContain("1 shipped");
	});

	it("skips a PR already in main and goes on", () => {
		const t = sandbox();
		const q = queue(t);
		t.setFake("included.1", "");
		const r = q(1, 2);
		expect(r.status).toBe(0);
		expect(r.stdout).toContain("1 already in main");
		expect(r.stdout).toContain("2 shipped");
		expect(r.stdout).not.toContain("1 main CI");
		expect(r.stdout.trim().split("\n").at(-1)).toBe("ALL-DONE");
	});

	it("ignores main's CI statuses of PRs outside the queue", () => {
		const t = sandbox();
		const q = queue(t);
		writeFileSync(t.status(99), "99 main CI failure (1)\n");
		const r = q(1, 2);
		expect(r.stdout).toContain("ALL-DONE");
	});
});

describe("CI docs_only", () => {
	const workflow = readFileSync(
		join(scripts, "../.github/workflows/ci.yml"),
		"utf8",
	);
	const step = workflow.match(
		/- id: diff[\s\S]*?run: \|\r?\n((?: {10}[^\n]*\n)+)/,
	)?.[1];
	for (const [name, before, after, expected] of [
		["Markdown only", ["a.md"], ["b.md"], true],
		["code deletion", ["a.ts"], [], false],
		["code to Markdown", ["a.ts"], ["a.md"], false],
		["Markdown to code", ["a.md"], ["a.ts"], false],
		["mixed", [], ["a.md", "b.ts"], false],
	] as const) {
		it(name, () => {
			if (!step) throw new Error("Missing CI diff step");
			const t = sandbox();
			const files = (paths: readonly string[]) =>
				Object.fromEntries(paths.map((path) => [path, "same\n"]));
			if (before.length) t.commit(t.root, files(before), "base");
			const base = t.git(t.root, "rev-parse", "HEAD");
			if (before.length) t.git(t.root, "rm", ...before);
			t.commit(t.root, files(after), "change");
			const output = join(t.dir, "output");
			const r = spawnSync("bash", ["-ec", step], {
				cwd: t.root,
				env: {
					...t.env,
					EVENT: "pull_request",
					BASE: base,
					HEAD: t.git(t.root, "rev-parse", "HEAD"),
					GITHUB_OUTPUT: output,
				},
				encoding: "utf8",
			});
			expect(r.status, r.stderr).toBe(0);
			expect(readFileSync(output, "utf8").trim()).toBe(`docs_only=${expected}`);
		});
	}
});
