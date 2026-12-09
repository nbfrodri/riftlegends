import { tmpdir } from "node:os";
import { expect, test } from "vitest";
import { tempRoot } from "./toy";

// #1207: a career write waits for fsync, which takes seconds on a busy
// runner's disk; the tests' folders go to memory where Linux has it.
test("puts the tests' folders in /dev/shm when it exists", () => {
	expect(tempRoot({ shm: true })).toBe("/dev/shm");
	expect(tempRoot({ shm: false })).toBe(tmpdir());
});

test("keeps the benches' folders on disk, since they time it", () => {
	expect(tempRoot({ shm: true, disk: true })).toBe(tmpdir());
});
