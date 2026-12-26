import { readFileSync } from "node:fs";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import {
	IDENTITY_IDS,
	regionStylesSchema,
} from "@rift-legends/contracts/region-styles";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { detectIdentities } from "../../packages/core/pipeline.ts";
import {
	buildRegionStyles,
	deriveRegionStyles,
	REGION_CAP,
	type StyleChampion,
} from "./region-styles.ts";

type Game = RealSnapshot["games"][number];
type Role = "top" | "jungle" | "mid" | "bot" | "support";
type Line = [champion: string, role: Role];

let next = 0;
/** A game with five picks per side; `minutes` and `kills` set the tempo. */
function game(
	blue: Line[],
	red: Line[],
	{ bans = [] as string[], minutes = 30, kills = 0 } = {},
): Game {
	const id = String(next++);
	const lines = (team: string, picks: Line[]) =>
		picks.map(([champion, role], i) => ({
			player: `${team}${i}`,
			team,
			champion,
			role,
			kills: i === 0 ? kills : 0,
		}));
	return {
		id,
		tournament: "Test",
		date: "2026-02-01T00:00:00Z",
		draftOrder: false,
		winner: "blue",
		lengthSeconds: minutes * 60,
		teams: [
			{ id: "blue", side: "blue", picks: blue.map(([c]) => c), bans },
			{ id: "red", side: "red", picks: red.map(([c]) => c), bans: [] },
		],
		lines: [...lines("blue", blue), ...lines("red", red)],
	};
}

const champion = (
	id: string,
	role: Role,
	archetypes: StyleChampion["archetypes"] = [],
): StyleChampion => ({
	id,
	positions: [{ role, tier: "B" }],
	archetypes,
	power: "mid",
	kit: [],
	ccKinds: [],
});

const roles: Role[] = ["top", "jungle", "mid", "bot", "support"];
/** Ten champions per role: `<role><n>`, so drafts are legal and distinct. */
const champions = roles.flatMap((role) =>
	Array.from({ length: 10 }, (_, n) => champion(`${role}${n}`, role)),
);
const team = (n: number, swap: Partial<Record<Role, string>> = {}): Line[] =>
	roles.map((role) => [swap[role] ?? `${role}${n}`, role]);

/**
 * A league where blue drafts its mid from `mids` (games per champion) and the
 * rest is the same in every game: red always plays the champions 1 and mid0.
 */
function league(
	id: string,
	mids: Record<string, number>,
	options?: Parameters<typeof game>[2],
) {
	return {
		id,
		games: Object.entries(mids).flatMap(([mid, count]) =>
			Array.from({ length: count }, () =>
				game(team(0, { mid }), team(1, { mid: "mid0" }), options),
			),
		),
	};
}

const biasOf = (
	styles: ReturnType<typeof deriveRegionStyles>,
	region: string,
	id: string,
	role: Role,
) =>
	styles.regions
		.find((style) => style.region === region)
		?.champions.find((row) => row.champion === id && row.role === role)?.bias ??
	0;

const BASE = { mid1: 30, mid2: 25, mid3: 20, mid4: 15, mid5: 10 };

describe("M11 bias from the league presence against the mean", () => {
	// AAA plays mid9 most and never mid5; the others never play mid9.
	const leagues = [
		league("AAA", { mid9: 30, mid1: 25, mid2: 20, mid3: 15, mid4: 10 }),
		league("BBB", BASE),
		league("CCC", BASE),
	];
	const styles = deriveRegionStyles(leagues, champions);

	it("rates up what a league plays more than the mean and down what it plays less", () => {
		expect(biasOf(styles, "AAA", "mid9", "mid")).toBeGreaterThan(0);
		expect(biasOf(styles, "BBB", "mid9", "mid")).toBeLessThan(0);
		expect(biasOf(styles, "CCC", "mid9", "mid")).toBeLessThan(0);
		expect(biasOf(styles, "BBB", "mid5", "mid")).toBeGreaterThan(0);
	});

	it("counts places, not tier borders: one place up is a fraction of a step", () => {
		// BBB plays mid5 one place above the mean (sixth instead of seventh of ten).
		expect(biasOf(styles, "BBB", "mid5", "mid")).toBeLessThan(REGION_CAP / 4);
	});

	it("is reproducible", () => {
		expect(deriveRegionStyles(leagues, champions)).toEqual(styles);
	});

	it("leaves what every league plays alike without bias", () => {
		for (const region of ["AAA", "BBB", "CCC"]) {
			expect(biasOf(styles, region, "top1", "top")).toBe(0);
			expect(biasOf(styles, region, "mid0", "mid")).toBe(0);
		}
	});

	it("shrinks a champion with 2 games in a league almost to 0", () => {
		const few = { mid4: 1, mid5: 1, mid6: 1 };
		const rare = deriveRegionStyles(
			[
				league("AAA", { mid1: 45, mid2: 30, mid3: 20, ...few, mid9: 2 }),
				league("BBB", {
					mid1: 45,
					mid2: 30,
					mid3: 20,
					...few,
					mid7: 1,
					mid8: 1,
				}),
			],
			champions,
		);
		const bias = biasOf(rare, "AAA", "mid9", "mid");
		expect(bias).toBeGreaterThan(0);
		expect(bias).toBeLessThan(REGION_CAP / 5);
	});
});

describe("M12 cap", () => {
	const mids = fc.record({
		mid1: fc.nat(30),
		mid5: fc.nat(30),
		mid9: fc.nat(30),
		mid2: fc.integer({ min: 1, max: 30 }),
	});
	it("no bias passes the cap, whatever the games", async () => {
		await fc.assert(
			fc.property(mids, mids, mids, (a, b, c) => {
				const styles = deriveRegionStyles(
					[league("AAA", a), league("BBB", b), league("CCC", c)],
					champions,
				);
				for (const style of styles.regions) {
					for (const { bias } of style.champions) {
						expect(Math.abs(bias)).toBeLessThanOrEqual(REGION_CAP);
						expect(bias).not.toBe(0);
					}
					for (const { bias } of style.identities)
						expect(Math.abs(bias)).toBeLessThanOrEqual(REGION_CAP);
					for (const value of Object.values(style.curve))
						expect(Math.abs(value)).toBeLessThanOrEqual(REGION_CAP);
				}
			}),
			{ seed: 1461, numRuns: 50 },
		);
	});
});

describe("M13 identities", () => {
	const pokers = ["mid", "bot", "support"].map((role) =>
		champion(`poke-${role}`, role as Role, ["poke"]),
	);
	const siege = { ...champion("siege-top", "top"), kit: ["siege"] };
	const content = [...champions, ...pokers, siege];
	const sieging = () => ({
		top: "siege-top",
		mid: "poke-mid",
		bot: "poke-bot",
		support: "poke-support",
	});
	const plain = () => game(team(0), team(1));
	const styles = deriveRegionStyles(
		[
			{
				id: "AAA",
				games: Array.from({ length: 100 }, () =>
					game(team(0, sieging()), team(1)),
				),
			},
			{ id: "BBB", games: Array.from({ length: 100 }, plain) },
		],
		content,
	);
	const identity = (region: string, id: string) =>
		styles.regions
			.find((style) => style.region === region)
			?.identities.find((row) => row.identity === id);

	it("measures each identity with the detector of plan 08", () => {
		expect(identity("AAA", "siege")?.share).toBe(5000);
		expect(identity("AAA", "siege")?.bias).toBeGreaterThan(0);
	});

	it("rates down an identity a league never drafts", () => {
		expect(identity("BBB", "siege")?.share).toBe(0);
		expect(identity("BBB", "siege")?.bias).toBeLessThan(0);
	});

	it("names the identities as the detector does", () => {
		expect(detectIdentities([]).plans.map(({ id }) => id)).toEqual([
			...IDENTITY_IDS,
		]);
	});

	it("leaves out an identity no league drafts", () => {
		expect(identity("AAA", "dive")).toBeUndefined();
		expect(IDENTITY_IDS).toContain("dive");
	});
});

describe("M14 power curve only when the tempo backs it", () => {
	const leagues = (kills: number) => [
		league("AAA", BASE, { kills }),
		league("BBB", BASE, { kills: 20 }),
		league("CCC", BASE, { kills: 20 }),
	];

	it("stays neutral with small tempo differences", () => {
		for (const style of deriveRegionStyles(leagues(22), champions).regions)
			expect(style.curve).toEqual({ early: 0, mid: 0, late: 0 });
	});

	it("leans early in a much faster league and late in the slower ones", () => {
		const styles = deriveRegionStyles(leagues(40), champions);
		const curve = (id: string) =>
			styles.regions.find((style) => style.region === id)?.curve;
		expect(curve("AAA")?.early).toBeGreaterThan(0);
		expect(curve("AAA")?.late).toBe(-(curve("AAA")?.early ?? 0));
		expect(curve("AAA")?.mid).toBe(0);
		expect(curve("BBB")?.early).toBeLessThan(0);
	});
});

describe("real content", () => {
	const committed = regionStylesSchema.parse(
		JSON.parse(
			readFileSync(
				new URL(
					"../../packages/core/content/real/region-styles.json",
					import.meta.url,
				),
				"utf8",
			),
		),
	);

	it("the committed file is reproducible from the snapshot", () => {
		expect(buildRegionStyles()).toEqual(committed);
	});

	it("M12: every bias stays within the cap", () => {
		for (const { champions, identities } of committed.regions)
			for (const { bias } of [...champions, ...identities])
				expect(Math.abs(bias)).toBeLessThanOrEqual(committed.regionCap);
	});

	it("cannot read higher what is already the best of its role: Nautilus in the LEC (+18 pp)", () => {
		const lec = committed.regions.find(({ region }) => region === "LEC");
		const nautilus = lec?.champions.find(
			({ champion, role }) => champion === "Nautilus" && role === "support",
		);
		expect(nautilus?.bias ?? 0).toBe(0);
	});

	it("M14: the six leagues of 2026 differ too little in tempo for a curve bias", () => {
		expect(committed.regions.map(({ region }) => region).sort()).toEqual([
			"CBLOL",
			"LCK",
			"LCP",
			"LCS",
			"LEC",
			"LPL",
		]);
		for (const { curve } of committed.regions)
			expect(curve).toEqual({ early: 0, mid: 0, late: 0 });
	});

	it("keeps the Leaguepedia attribution", () => {
		expect(committed.provenance.licence).toBe("CC BY-SA 3.0");
		expect(committed.provenance.attribution).toContain("Leaguepedia");
	});
});
