import { describe, expect, test } from "vitest";
import teams from "../../../packages/core/content/real/teams.json";
import { contrast } from "../../../packages/ui-kit/test/colour-vision";
import { areAlike, clubColours } from "../src/renderer/assets/club-colours";

// The colours of the clubs in the covers of the news (#2255): every club of
// the real content has been looked at, and its crest is seen on its zone.

/** What nobody has given colours to: second divisions, made-up clubs. */
const neutral = clubColours("forge");

test.each(teams.map(({ id }) => id))("%s has colours of its own", (id) => {
	expect(clubColours(id)).not.toBe(neutral);
});

test("a club without colours has the neutral ones, whatever its name", () => {
	expect(clubColours("Forge Academy")).toBe(neutral);
	expect(clubColours("constructor")).toBe(neutral);
});

test("two clubs of nearly the same colour are known to be alike", () => {
	expect(areAlike("Team Vitality", "Natus Vincere")).toBe(true);
	expect(areAlike("Team Vitality", "T1")).toBe(false);
	expect(areAlike("forge", "shoal")).toBe(true);
});

describe.each([...teams.map(({ id }) => id), "forge"])(
	"the colours of %s",
	(id) => {
		const { field, zone } = clubColours(id);

		// WCAG 1.4.11: what draws something is told from what is next to it. The
		// field is the colour of the crest, which stands on the zone.
		test("are told from each other", () => {
			expect(contrast(field, zone)).toBeGreaterThanOrEqual(3);
		});
	},
);
