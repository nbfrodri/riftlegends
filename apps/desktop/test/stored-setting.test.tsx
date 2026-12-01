// A DOM test: it needs `localStorage`.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { storedSetting } from "../src/renderer/settings/stored-setting";

// Plan 32, E2: one helper reads, validates, stores and announces each setting.

const KEY = "riftlegends.test";
const level = (value: unknown) =>
	typeof value === "number" && value >= 0 && value <= 100 ? value : null;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("storedSetting", () => {
	test("without a stored value it gives the fallback", () => {
		expect(storedSetting(KEY, level, 50).get()).toBe(50);
	});

	test("a stored value that is not valid gives the fallback", () => {
		for (const raw of ["900", "{nope", '"x"']) {
			localStorage.setItem(KEY, raw);
			expect(storedSetting(KEY, level, 50).get()).toBe(50);
		}
	});

	test("set stores the value, keeps it and tells who listens", () => {
		const setting = storedSetting(KEY, level, 50);
		const listener = vi.fn();
		const stop = setting.subscribe(listener);
		setting.set(80);
		expect(setting.get()).toBe(80);
		expect(localStorage.getItem(KEY)).toBe("80");
		expect(storedSetting(KEY, level, 50).get()).toBe(80);
		expect(listener).toHaveBeenCalledTimes(1);
		stop();
		setting.set(10);
		expect(listener).toHaveBeenCalledTimes(1);
	});

	test("get caches until it is asked to reload", () => {
		const setting = storedSetting(KEY, level, 50);
		expect(setting.get()).toBe(50);
		localStorage.setItem(KEY, "70");
		expect(setting.get()).toBe(50);
		expect(setting.get({ reload: true })).toBe(70);
	});

	test("objects round-trip as JSON; plain strings and booleans keep their stored form", () => {
		const pair = storedSetting(
			"riftlegends.pair",
			(value) =>
				typeof value === "object" && value !== null && "a" in value
					? (value as { a: number })
					: null,
			{ a: 0 },
		);
		pair.set({ a: 3 });
		expect(localStorage.getItem("riftlegends.pair")).toBe('{"a":3}');

		const word = storedSetting(
			"riftlegends.word",
			(value) => (typeof value === "string" ? value : null),
			"",
		);
		localStorage.setItem("riftlegends.word", "es");
		expect(word.get({ reload: true })).toBe("es");
		word.set("en");
		expect(localStorage.getItem("riftlegends.word")).toBe("en");

		const flag = storedSetting(
			"riftlegends.flag",
			(value) => (typeof value === "boolean" ? value : null),
			true,
		);
		localStorage.setItem("riftlegends.flag", "false");
		expect(flag.get({ reload: true })).toBe(false);
	});

	test("storage that throws never blocks the app", () => {
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new Error("blocked");
		});
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("blocked");
		});
		const setting = storedSetting(KEY, level, 50);
		expect(setting.get()).toBe(50);
		setting.set(60);
		// The change still applies for this session.
		expect(setting.get()).toBe(60);
	});
});
