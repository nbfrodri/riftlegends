import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { patchNotes } from "./notes";

// Plan 18, M10: the notes tell each change, never its size.

const figures = { presence: 5000, picks: 40, wins: 20 };
const changes = [
	{ champion: "Azir", role: "mid", step: -8000, reason: "dominant" },
	{ champion: "Zilean", role: "support", step: 6000, reason: "forgotten" },
	{ champion: "Ahri", role: "mid", step: 5000, reason: "adjustment" },
	{ champion: "Annie", role: "mid", step: -5000, reason: "adjustment" },
] as const;

describe("the notes of a patch", () => {
	const notes = patchNotes(
		changes.map((change) => ({ ...change, ...figures })),
	);

	it("give each change its role, direction and reason", () => {
		expect(notes.mid).toEqual([
			{ champion: "Azir", direction: "nerf", reason: "dominant", ...figures },
			{ champion: "Ahri", direction: "buff", reason: "adjustment", ...figures },
			{
				champion: "Annie",
				direction: "nerf",
				reason: "adjustment",
				...figures,
			},
		]);
		expect(notes.support).toEqual([
			{
				champion: "Zilean",
				direction: "buff",
				reason: "forgotten",
				...figures,
			},
		]);
	});

	it("leave a role without changes empty", () => {
		expect(Object.keys(notes)).toEqual([...ROLES]);
		expect(notes.top).toEqual([]);
	});

	it("never carry the size of a change", () => {
		expect(JSON.stringify(notes)).not.toMatch(/step|power|8000|6000/);
	});
});
