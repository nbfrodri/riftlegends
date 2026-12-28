import { cleanup } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { seenMail, seenNews } from "../src/renderer/careers/seen-marks";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";

// Plan 56, G6 (#2122): how much of a career's mail the user has seen.

afterEach(() => {
	cleanup();
	seenMail.set({});
	seenNews.set({});
});

const careers = careersCore();

test("a mark ahead of a career put back is trimmed when it opens", async () => {
	const [id = ""] = careers.create({ name: "Forge 2026" });
	seenMail.set({ [id]: 1_000_000, other: 1_000_000 });
	seenNews.set({ [id]: "2026-3" });
	await openCareer(careers);
	const { [id]: mark, other } = seenMail.get();
	expect(mark).toBeLessThan(1_000);
	// Neither another career's nor the news' change.
	expect(other).toBe(1_000_000);
	expect(seenNews.get()).toEqual({ [id]: "2026-3" });
});

test("a career without a mark opens without one, so nothing is new", async () => {
	const [id = ""] = careers.create({ name: "Otra" });
	seenMail.set({ other: 5 });
	await openCareer(careers);
	expect(seenMail.get()).toEqual({ other: 5 });
	expect(id).not.toBe("");
});

test.each(["[1", '{"a":-1}', '{"a":"9"}', "7"])(
	"what is stored as %s is no mark",
	(stored) => {
		localStorage.setItem("riftlegends.mail.seen", stored);
		expect(seenMail.get({ reload: true })).toEqual({});
	},
);
