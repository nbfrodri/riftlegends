import { describe, expect, it } from "vitest";
import { realProEarlySchema } from "../draft/real-pro-early";

const minutes = Array.from({ length: 12 }, (_, i) => i);

const file = {
	provenance: {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		licence: "CC BY-SA 3.0",
		attribution: "x",
		season: 2026,
	},
	games: { LCK: 3 },
	deaths: minutes,
	ganks: minutes,
	skirmishes: minutes,
	laneKills: minutes,
};

describe("realProEarlySchema (#1301)", () => {
	it("accepts the early plays by minute", () => {
		expect(realProEarlySchema.parse(file)).toEqual(file);
	});

	it.each(["deaths", "ganks", "skirmishes", "laneKills"] as const)(
		"wants the twelve minutes from 2:00 to 14:00 of the %s, with some play in them",
		(play) => {
			for (const wrong of [
				minutes.slice(1),
				[...minutes, 1],
				minutes.map(() => 0),
			])
				expect(() =>
					realProEarlySchema.parse({ ...file, [play]: wrong }),
				).toThrow();
		},
	);
});
