import { copyFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as atomic from "../atomic";
import { careerLibrary } from "../index";
import { firstCareer, label, tempDir } from "./toy";

// #1163: restoring a copy writes the career's file like every other write
// (#973): synced before the rename, and a failure leaves the career as it was.

vi.mock("../atomic", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../atomic")>();
	return { ...actual, writeAtomic: vi.fn(actual.writeAtomic) };
});

const root = tempDir();
const folder = () => join(root(), "careers");

const withCopy = () => {
	const careers = careerLibrary(
		folder(),
		() => new Date(Date.UTC(2026, 11, 1)),
	);
	const { career } = firstCareer();
	careers.create("c1", { ...career, label }).close();
	const path = join(folder(), "c1.sqlite");
	mkdirSync(join(folder(), "backups", "c1"), { recursive: true });
	const copy = join(folder(), "backups", "c1", "month-2026-01.sqlite");
	copyFileSync(path, copy);
	return { careers, path };
};

describe("restoring a copy writes atomically (#1163)", () => {
	it("goes through the atomic helper, targeting the career's file", async () => {
		const { careers, path } = withCopy();
		vi.mocked(atomic.writeAtomic).mockClear();
		await careers.restore("c1", "month-2026-01");
		expect(
			vi.mocked(atomic.writeAtomic).mock.calls.map(([to]) => to),
		).toContain(path);
		expect(readdirSync(folder()).sort()).toEqual(["backups", "c1.sqlite"]);
	});

	it("leaves the career as it was when the write fails", async () => {
		const { careers, path } = withCopy();
		const before = readFileSync(path);
		vi.mocked(atomic.writeAtomic).mockImplementationOnce(() => {
			throw new Error("sync failed");
		});
		await expect(careers.restore("c1", "month-2026-01")).rejects.toThrow(
			"sync failed",
		);
		expect(readFileSync(path).equals(before)).toBe(true);
	});
});
