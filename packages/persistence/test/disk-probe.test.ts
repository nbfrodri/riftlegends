import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	diskProbe,
	judgeTime,
	NORMAL_DISK_MS,
	PROBE_EVERY,
} from "./disk-probe";
import { tempDir } from "./toy";

// #2050: a time budget is judged against the code, not against the disk of
// the runner that measured it.

const dir = tempDir();
const slow = NORMAL_DISK_MS + 0.1;

/** What `judgeTime` did: nothing, not judged or a failure. */
function verdict(fits: boolean, disk: number, notJudged?: string) {
	const skip = vi.fn((note?: string): never => {
		throw new Error(`skipped: ${note}`);
	});
	try {
		judgeTime({ label: "save", fits, disk, skip, notJudged });
		return "fits";
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
}

describe("judgeTime", () => {
	it("accepts a time within its budget, whatever the disk", () => {
		expect(verdict(true, 1)).toBe("fits");
		expect(verdict(true, slow)).toBe("fits");
	});

	it("fails a time over its budget on a normal disk", () => {
		expect(verdict(false, NORMAL_DISK_MS)).toMatch(/^save: over its budget/);
	});

	it("does not judge a time over its budget on a slow disk, and says so", () => {
		expect(verdict(false, slow)).toMatch(/^skipped: save: not judged/);
	});

	it("leaves each time not judged in the file the workflow reads", () => {
		const file = join(dir(), "not-judged");
		verdict(true, slow, file);
		verdict(false, 1, file);
		expect(existsSync(file)).toBe(false);
		verdict(false, slow, file);
		verdict(false, slow, file);
		const lines = readFileSync(file, "utf8").trimEnd().split("\n");
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain("save: not judged");
	});
});

describe("diskProbe", () => {
	it("times a write of its own once every few commands", () => {
		const probe = diskProbe(dir());
		expect(probe.times).toEqual([]);
		for (let n = 0; n < 3 * PROBE_EVERY; n++) probe.command();
		expect(probe.times).toHaveLength(3);
		expect(Math.min(...probe.times)).toBeGreaterThan(0);
		probe.close();
	});
});
