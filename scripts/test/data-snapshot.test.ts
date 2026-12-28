import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const workflow = readFileSync(
	".github/workflows/data-snapshot.yml",
	"utf8",
).replaceAll("\r\n", "\n");
const steps = workflow.split("\n      - ");
const step = (id: string) =>
	steps.find((block) => block.includes(`\n        id: ${id}\n`)) ?? "";

test("snapshot timeout leaves room for timelines and saves without hiding failure", () => {
	expect(workflow).toContain("\n    timeout-minutes: 150\n");
	expect(step("snapshot")).toContain("timeout-minutes: 45");
	expect(step("snapshot")).not.toContain("continue-on-error");
	expect(step("refresh")).toContain("timeout-minutes: 90");
});

const day = `\${{ steps.date.outputs.utc }}`;
for (const [id, prefix] of [
	["raw", `leaguepedia-raw-${day}`],
	["history", "leaguepedia-history-v2-"],
] as const) {
	test(`${id} resumes on retries and saves growth even after cancellation`, () => {
		const restore = step(id);
		const suffix = `-\${{ github.run_id }}-\${{ github.run_attempt }}`;
		const key = id === "raw" ? prefix : prefix + day;
		expect(restore).toContain(`key: ${key}${suffix}`);
		expect(restore).toContain(`restore-keys: |\n            ${prefix}`);
		if (id === "raw") {
			expect(restore.split("restore-keys: |")[1]?.trim()).toBe(prefix);
		}
		const save = steps.find((block) =>
			block.includes(`key: \${{ steps.${id}.outputs.cache-primary-key }}`),
		);
		expect(save).toContain("actions/cache/save@");
		expect(save).toContain(
			`if: always() && steps.downloads.outputs.${id} == 'true'`,
		);
	});
}

test("only completed responses beyond the restored counts trigger a save", () => {
	const progress = step("downloads");
	expect(progress).toContain(
		"if: always() && steps.before.outcome == 'success'",
	);
	expect(steps.indexOf(step("before"))).toBeLessThan(
		steps.indexOf(step("snapshot")),
	);
	expect(steps.indexOf(progress)).toBeGreaterThan(
		steps.indexOf(step("content")),
	);
	const root = mkdtempSync("node_modules/snapshot-").replaceAll("\\", "/");
	try {
		const raw = `${root}/raw`;
		const history = `${root}/history`;
		const output = `${root}/output`;
		const run = (block: string) => {
			writeFileSync(output, "");
			execFileSync("bash", ["-ec", block.split("run: |\n")[1] ?? ""], {
				env: {
					...process.env,
					RIFT_LEGENDS_DATA_CACHE: raw,
					RIFT_LEGENDS_HISTORY_CACHE: history,
					GITHUB_OUTPUT: output,
					RAW_BEFORE: "1",
					HISTORY_BEFORE: "0",
				},
			});
			return readFileSync(output, "utf8").trim();
		};
		mkdirSync(raw);
		writeFileSync(join(raw, "old.json"), "{}");
		expect(run(step("before"))).toBe("raw=1\nhistory=0");
		writeFileSync(join(raw, "partial.json.tmp"), "{");
		expect(run(progress)).toBe("");
		writeFileSync(join(history, "page.json"), "{}");
		expect(run(progress)).toBe("history=true");
		writeFileSync(join(raw, "new.json"), "{}");
		expect(run(progress)).toBe("raw=true\nhistory=true");
	} finally {
		rmSync(root, { recursive: true });
	}
});
