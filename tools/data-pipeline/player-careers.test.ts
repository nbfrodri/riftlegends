import { expect, test } from "vitest";
import {
	buildPlayerCareers,
	parsePlayerCareers,
	serializePlayerCareers,
} from "./player-careers.ts";

const people = [
	{
		Link: "kiin",
		Leagues:
			"2017|LoL Champions Korea,2018|World Championship,2018|LoL Champions Korea,2019|Tencent LoL Pro League,2019|LCK Challengers League",
	},
	{ Link: "Stranger", Leagues: "2019|LoL Champions Korea" },
	{ Link: null, Leagues: "2019|LoL Champions Korea" },
];
const stats = [
	{ Link: "Kiin", Year: "2019", Team: "B" },
	{ Link: "Kiin", Year: "2019", Team: "A" },
	{ Link: "Kiin", Year: "2019", Team: "A" },
	{ Link: "Kiin", Year: "2020", Team: "A" },
	// Picks of other competitions come without a team.
	{ Link: "Kiin", Year: "2021" },
	{ Link: "Stranger", Year: "2019", Team: "A" },
];

test("each player of the content gets the regions and the clubs of each year", () => {
	expect(buildPlayerCareers(people, stats, ["Kiin", "Nobody"])).toEqual([
		{
			id: "Kiin",
			years: [
				{ year: 2017, regions: ["LCK"], clubs: [] },
				{ year: 2018, regions: ["LCK"], clubs: [] },
				{ year: 2019, regions: ["LCK", "LPL"], clubs: ["A", "B"] },
				{ year: 2020, regions: [], clubs: ["A"] },
			],
		},
	]);
});

test("the order of the Leaguepedia rows does not change the file", () => {
	expect(
		buildPlayerCareers([...people].reverse(), [...stats].reverse(), ["Kiin"]),
	).toEqual(buildPlayerCareers(people, stats, ["Kiin"]));
});

test("the file reads back, and a malformed one is an error", () => {
	const players = buildPlayerCareers(people, stats, ["Kiin"]);
	const provenance = {
		source: "Leaguepedia",
		domain: "lol.fandom.com",
		retrievedAt: "2026-12-21T00:00:00.000Z",
		licence: "CC BY-SA 3.0",
		attribution: "Leaguepedia",
	};
	const body = serializePlayerCareers({ provenance, players });
	expect(parsePlayerCareers(body)).toEqual({ provenance, players });
	expect(() =>
		parsePlayerCareers(body.replace('"year":2017', '"year":"x"')),
	).toThrow();
});
