import { readFileSync } from "node:fs";
import { validateFormat } from "@rift-legends/contracts";
import { realInternationalsSchema } from "@rift-legends/contracts/real-internationals";
import { describe, expect, it } from "vitest";
import { checkInternational } from "./international-check.ts";
import {
	buildInternationalFormats,
	formatSources,
	internationalFormatFiles,
	unverifiedFormats,
} from "./international-formats.ts";

const content = new URL("../../packages/core/content/real/", import.meta.url);
const data = realInternationalsSchema.parse(
	JSON.parse(readFileSync(new URL("internationals.json", content), "utf8")),
);
const formats = buildInternationalFormats(data);
const event = (id: string) => {
	const found = data.events.find((e) => e.id === id);
	if (!found) throw new Error(`No ${id}`);
	return found;
};
const clone = <T>(value: T): T => structuredClone(value);
const regions = new Map<string, string>(
	(
		JSON.parse(readFileSync(new URL("teams.json", content), "utf8")) as {
			id: string;
			league: string;
		}[]
	).map(({ id, league }) => [id, league]),
);
const check = (
	e: Parameters<typeof checkInternational>[0],
	competition: Parameters<typeof checkInternational>[1],
) => checkInternational(e, competition, regions);
/** The event with two team names swapped in every series. */
function swapped(id: string, a: string, b: string) {
	const changed = clone(event(id));
	const swap = (team: string) => (team === a ? b : team === b ? a : team);
	for (const m of changed.matches) {
		m.team1 = swap(m.team1);
		m.team2 = swap(m.team2);
	}
	return changed;
}
const stageOf = (id: keyof typeof formats, stage: string) => {
	const found = formats[id].stages.find((s) => s.id === stage);
	if (!found) throw new Error(`No ${id} ${stage}`);
	return found;
};
/** `id` with `draw` replacing the draw of one stage. */
function withDraw(id: keyof typeof formats, stage: string, draw: object) {
	const changed = clone(formats[id]);
	const target = changed.stages.find((s) => s.id === stage);
	if (!target) throw new Error(`No ${id} ${stage}`);
	Object.assign(target, { draw });
	return changed;
}

describe("V1 the 2026 international formats pass the validation", () => {
	it("builds First Stand, MSI and Worlds as valid competitions", () => {
		expect(Object.keys(formats)).toEqual(["first-stand", "msi", "worlds"]);
		for (const [id, competition] of Object.entries(formats)) {
			const result = validateFormat(competition);
			expect(result, id).toMatchObject({ ok: true });
			expect(competition.id).toBe(id);
			expect(competition.kind).toBe("international");
		}
	});

	it("keeps the generated files in content/real/formats up to date", () => {
		for (const [file, competition] of Object.entries(
			internationalFormatFiles(formats),
		)) {
			expect(readFileSync(new URL(`formats/${file}`, content), "utf8")).toBe(
				`${JSON.stringify(competition, null, "\t")}\n`,
			);
		}
	});

	it("gives every stage a window that covers its real dates", () => {
		for (const { id, matches } of data.events) {
			const first = matches[0]?.date as string;
			const year = Number(first.slice(0, 4));
			const day = (date: string) =>
				Math.floor((Date.parse(date) - Date.UTC(year, 0, 1)) / 86_400_000);
			const stages = formats[id as keyof typeof formats].stages;
			// The first and last series of the event sit inside the first and last window.
			const starts = stages.map((s) => s.window.startWeek);
			expect(Math.floor(day(first) / 7)).toBe(Math.min(...starts));
			const ends = stages.map((s) => s.window.startWeek + s.window.weeks);
			const last = matches.at(-1)?.date as string;
			expect(Math.floor(day(last) / 7) + 1).toBe(Math.max(...ends));
		}
	});
});

describe("R1 each format reproduces the 2026 series", () => {
	for (const id of ["first-stand", "msi", "worlds"] as const) {
		it(`${id}: teams, series per stage and Bo per round match`, () => {
			expect(check(event(id), formats[id])).toEqual([]);
		});
	}

	it("worlds: 16 teams play a Swiss to 3 wins or 3 losses, then 8 play a Bo5 bracket", () => {
		const stages = formats.worlds.stages;
		expect(stages.map((s) => s.play.type)).toEqual([
			"doubleElim",
			"swiss",
			"singleElim",
		]);
		expect(stages[1]?.play).toMatchObject({
			size: 16,
			wins: 3,
			losses: 3,
			bestOf: 1,
			decisiveBestOf: 3,
		});
	});

	it("detects a changed Bo", () => {
		const changed = clone(event("msi"));
		const final = changed.matches.at(-1);
		if (!final) throw new Error("no final");
		Object.assign(final, { bestOf: 3, score1: 2, score2: 0 });
		expect(check(changed, formats.msi).join("\n")).toMatch(/best of/i);
	});

	it("detects a pairing the bracket does not allow", () => {
		const changed = clone(event("worlds"));
		const quarter = changed.matches.find((m) => m.tab === "Semifinals");
		if (!quarter) throw new Error("no semifinal");
		quarter.team2 = "Cloud9";
		expect(check(changed, formats.worlds).length).toBeGreaterThan(0);
	});

	it("detects a series that no stage describes", () => {
		const changed = clone(event("first-stand"));
		const extra = clone(changed.matches[0]);
		if (!extra) throw new Error("no series");
		extra.tab = "Wildcard";
		extra.id = "extra";
		changed.matches.push(extra);
		expect(check(changed, formats["first-stand"]).join("\n")).toMatch(
			/no stage/i,
		);
	});

	it("detects a team count that differs from the stage size", () => {
		const changed = clone(event("worlds"));
		changed.matches = changed.matches.filter(
			(m) => !(m.tab === "Quarterfinals" && m.team1 === "Gen.G"),
		);
		expect(check(changed, formats.worlds).join("\n")).toMatch(/teams/i);
	});
});

describe("R2 unconfirmed data is marked and listed", () => {
	it("verifies First Stand, MSI and Worlds, so none is left to list", () => {
		expect(unverifiedFormats(formats)).toEqual([]);
		for (const competition of Object.values(formats))
			expect(competition.verified).toBe(true);
	});

	it("lists a format only while it is not verified", () => {
		const unverified = {
			...clone(formats.msi),
			verified: false,
		} as typeof formats.msi;
		expect(
			unverifiedFormats({ ...formats, msi: unverified }).map(({ id }) => id),
		).toEqual(["msi"]);
	});

	it("models the First Stand groups as GSL without a grand final", () => {
		const groups = formats["first-stand"].stages.filter((s) =>
			s.id.startsWith("group"),
		);
		expect(groups).toHaveLength(2);
		for (const { play } of groups)
			expect(play).toMatchObject({ type: "doubleElim", grandFinal: null });
		const reasons = unverifiedFormats(formats).flatMap((f) => f.reasons);
		expect(reasons.join(" ")).not.toMatch(/grand final/i);
	});

	it("cites an official source for every verified format", () => {
		for (const [id, competition] of Object.entries(formats)) {
			if (!competition.verified) continue;
			const sources = formatSources(id as keyof typeof formats);
			expect(
				sources.some((url) => url.startsWith("https://lolesports.com/")),
			).toBe(true);
			for (const url of sources) expect(url).toMatch(/^https:\/\//);
		}
	});
});

describe("SO12–SO16 MSI and Worlds declare their real draws", () => {
	it("MSI draws its bracket by four tiers, 1 v 4 and 2 v 3, same region on opposite sides", () => {
		expect(stageOf("msi", "bracket").draw).toEqual({
			tiers: [
				[1, 2],
				[3, 4],
				[5, 6],
				[7, 8],
			],
			meet: [
				[1, 4],
				[2, 3],
			],
			avoid: ["regionHalf"],
		});
	});

	it("MSI tiers follow the 2026 First Stand region ranking, then LPL 2 and the play-in winner", () => {
		const [direct] = stageOf("msi", "bracket").entrants as unknown as [
			{ places: { league: string; place: number }[] },
		];
		expect(direct.places.map((p) => `${p.league}${p.place}`)).toEqual([
			"LPL1",
			"LEC1",
			"LCK1",
			"LCS1",
			"LCP1",
			"CBLOL1",
			"LPL2",
		]);
	});

	it("MSI seeds its play-in by the 2026 First Stand ranking: LEC, LCK, LCS, LCP", () => {
		const source = stageOf("msi", "playin").entrants as unknown as {
			places: { league: string; place: number }[];
		};
		expect(source.places.map((p) => `${p.league}${p.place}`)).toEqual([
			"LEC2",
			"LCK2",
			"LCS2",
			"LCP2",
		]);
	});

	it("Worlds fills its four Swiss pots as the real 2026 draw pools", () => {
		const [direct] = stageOf("worlds", "swiss").entrants as unknown as [
			{ places: { league: string; place: number }[] },
		];
		const places = direct.places.map((p) => `${p.league}${p.place}`);
		// Pot 4 ends with the play-in winner, the second entrant source.
		expect([0, 4, 8, 12].map((k) => places.slice(k, k + 4))).toEqual([
			["LCK1", "LPL1", "LCS1", "LEC1"],
			["LCP1", "CBLOL1", "LCK2", "LPL2"],
			["LCS2", "LEC2", "LCK3", "LPL3"],
			["LCP2", "LPL4", "LCK4"],
		]);
	});

	it("R1 rejects a Swiss round 1 outside the pots", () => {
		// LYON (LCS) takes the place of Bilibili Gaming (pot 2) against Movistar KOI (pot 3).
		expect(
			check(
				swapped("worlds", "Bilibili Gaming", "LYON (2024 American Team)"),
				formats.worlds,
			).join("\n"),
		).toMatch(/swiss: draw: no seating of the real teams keeps the pots/);
	});

	it("R1 rejects a Swiss round 1 between two teams of one region", () => {
		// LØS takes the place of Gen.G, who then meets T1 (both LCK).
		expect(
			check(swapped("worlds", "Gen.G", "LØS"), formats.worlds).join("\n"),
		).toMatch(/swiss: draw breaks region/);
	});

	it("SO16: Worlds draws its play-in freely, one tier of four", () => {
		expect(stageOf("worlds", "playin").draw).toEqual({
			tiers: [[1, 2, 3, 4]],
			meet: [],
			avoid: [],
		});
	});

	it("Worlds draws the 3-0 teams against 3-2 teams and the rest at random", () => {
		expect(stageOf("worlds", "knockout").draw).toEqual({
			tiers: [
				[1, 2],
				[3, 4, 5],
				[6, 7, 8],
			],
			meet: [[1, 3]],
			avoid: [],
		});
	});

	it("SO13: a real first round that breaks the tiers fails R1", () => {
		// G2 (tier 1) takes the place of Hanwha Life (tier 2) against Team Secret Whales (tier 3).
		const problems = check(
			swapped("msi", "G2 Esports", "Hanwha Life Esports"),
			formats.msi,
		).join("\n");
		expect(problems).toMatch(/bracket: draw/);
		expect(problems).toMatch(/tier/);
	});

	it("SO13: a real first round with one region in the same half fails R1", () => {
		// LYON moves to the half of T1, and Hanwha Life (LCK) joins T1 there.
		expect(
			check(
				swapped("msi", "LYON (2024 American Team)", "Hanwha Life Esports"),
				formats.msi,
			).join("\n"),
		).toMatch(/bracket: draw breaks regionHalf/);
	});

	it("SO13: a Worlds quarterfinal outside the declared tiers fails R1", () => {
		const threeOneAgainstThreeO = withDraw("worlds", "knockout", {
			tiers: [
				[1, 2],
				[3, 4, 5],
				[6, 7, 8],
			],
			meet: [[1, 2]],
			avoid: [],
		});
		expect(check(event("worlds"), threeOneAgainstThreeO).join("\n")).toMatch(
			/knockout: draw/,
		);
	});

	it("the real 2026 quarterfinals had a Swiss rematch (Gen.G v LYON), so Worlds avoids none", () => {
		const noRematch = withDraw("worlds", "knockout", {
			...stageOf("worlds", "knockout").draw,
			avoid: ["rematch"],
		});
		expect(check(event("worlds"), noRematch).join("\n")).toMatch(
			/knockout: draw breaks rematch/,
		);
	});
});

describe("SO17 First Stand draws its groups from pots", () => {
	it("declares four pots of two, one per group slot, and no league twice", () => {
		for (const [index, id] of ["groupA", "groupB"].entries()) {
			const stage = stageOf("first-stand", id);
			expect(stage.draw).toEqual({ pots: 4, avoidSameLeague: true });
			const source = stage.entrants as unknown as {
				places: { league: string; place: number }[];
				group: object;
			};
			expect(source.group).toEqual({ index: index + 1, count: 2 });
			expect(source.places.map((p) => `${p.league}${p.place}`)).toEqual([
				"LPL1",
				"LCK1",
				"LEC1",
				"LCS1",
				"LCP1",
				"CBLOL1",
				"LCK2",
				"LPL2",
			]);
		}
	});

	it("R1 accepts the real 2026 groups as a valid draw", () => {
		expect(check(event("first-stand"), formats["first-stand"])).toEqual([]);
	});

	it("R1 rejects a group with two teams of one league", () => {
		// JD Gaming (LPL) joins Bilibili Gaming (LPL) in group A.
		expect(
			check(
				swapped("first-stand", "G2 Esports", "JD Gaming"),
				formats["first-stand"],
			).join("\n"),
		).toMatch(/groupA: draw breaks league/);
	});

	it("R1 rejects a group with two teams of one pot", () => {
		// LOUD and Team Secret Whales are both from pot 3 and share group A.
		expect(
			check(
				swapped("first-stand", "Bilibili Gaming", "LOUD"),
				formats["first-stand"],
			).join("\n"),
		).toMatch(/groupA: draw breaks pots/);
	});
});

describe("Q4–Q5 international seeding and stage links", () => {
	it("crosses the two First Stand group winners with the opposite runners-up", () => {
		expect(formats["first-stand"].stages.at(-1)?.entrants).toEqual([
			{ kind: "bracket", stage: "groupA", match: "U2-1", result: "winner" },
			{ kind: "bracket", stage: "groupB", match: "U2-1", result: "winner" },
			{ kind: "bracket", stage: "groupA", match: "L2-1", result: "winner" },
			{ kind: "bracket", stage: "groupB", match: "L2-1", result: "winner" },
		]);
	});

	it("MSI adds only the play-in champion to the seven direct qualifiers", () => {
		const bracket = formats.msi.stages.find((s) => s.id === "bracket");
		expect(bracket?.entrants).toEqual([
			{ kind: "qualified", competition: "msi", places: expect.any(Array) },
			{ kind: "bracket", stage: "playin", match: "GF", result: "winner" },
		]);
	});

	it("Worlds draws four pots including only the play-in champion", () => {
		const swiss = formats.worlds.stages.find((s) => s.play.type === "swiss");
		expect(swiss?.entrants).toEqual([
			{ kind: "qualified", competition: "worlds", places: expect.any(Array) },
			{ kind: "bracket", stage: "playin", match: "GF", result: "winner" },
		]);
		expect(swiss?.draw).toEqual({ pots: 4 });
		expect(swiss?.play).toMatchObject({
			round1: "pots",
			avoid: ["region", "rematch"],
		});
	});

	it("takes the knockout of Worlds from the top eight of the Swiss", () => {
		const knockout = formats.worlds.stages.at(-1);
		expect(knockout?.entrants).toEqual({
			kind: "standing",
			stage: "swiss",
			from: 1,
			to: 8,
		});
	});
});
