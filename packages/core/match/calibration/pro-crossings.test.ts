import type { Role } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts/roles";
import { describe, expect, it } from "vitest";
import { loadRealContent } from "../../content/real";
import { abs } from "../../math";
import { assertGolden } from "../../test/golden";
import { proCrossingFacts } from "../../test/pro-golden";
import { proTable, summary } from "../../test/pro-table";
import { SIM_VERSION } from "../../version";
import type { IdentityChampion } from "../composition/identities";
import { classify, type ProGame, proLines } from "./pro-crossings";

type Traits = Partial<IdentityChampion>;
const champion = (id: string, traits: Traits = {}): IdentityChampion => ({
	id,
	archetypes: ["carry"],
	power: "mid",
	kit: [],
	ccKinds: [],
	...traits,
});
/** A team of five champions, `<prefix>-<role>`, shaped by role. */
const team = (prefix: string, traits: Partial<Record<Role, Traits>> = {}) =>
	ROLES.map((role) => champion(`${prefix}-${role}`, traits[role]));
const COLLAPSE = {
	top: { archetypes: ["engage"] },
	jungle: { archetypes: ["engage"] },
	mid: { kit: ["aoe"] },
} as const satisfies Partial<Record<Role, Traits>>;
const SIEGE = {
	mid: { archetypes: ["poke"], kit: ["siege"] },
	bot: { archetypes: ["poke", "carry"] },
	support: { archetypes: ["poke"] },
} as const satisfies Partial<Record<Role, Traits>>;

const PICK = {
	jungle: { archetypes: ["pick"] },
	support: { kit: ["hook"], ccKinds: ["targeted"] },
} as const satisfies Partial<Record<Role, Traits>>;

const game = (
	id: string,
	winner: "A" | "B",
	blue: string,
	red: string,
	drop?: Role,
): ProGame =>
	({
		id,
		winner,
		teams: [
			{ id: "A", side: "blue", picks: [], bans: [] },
			{ id: "B", side: "red", picks: [], bans: [] },
		],
		lines: [
			...ROLES.filter((role) => role !== drop).map((role) => ({
				team: "A",
				role,
				champion: `${blue}-${role}`,
			})),
			...ROLES.map((role) => ({ team: "B", role, champion: `${red}-${role}` })),
		],
	}) as unknown as ProGame;

const champions = new Map(
	[
		...team("engage", COLLAPSE),
		...team("poke", SIEGE),
		...team("plain"),
		...team("pick", PICK),
	].map((c) => [c.id, c]),
);

describe("P1 · the pro measure classifies games with the match's detector (plan 41)", () => {
	it("finds engage over poke for blue and favours blue", () => {
		const { lines, skipped } = classify(
			[game("g", "A", "engage", "poke")],
			champions,
		);
		expect(skipped).toBe(0);
		expect(lines[0]?.rows.get("collapseVsSiege")).toEqual({
			side: "blue",
			weight: 10_000,
		});
		expect(lines[0]?.favoured).toBe("blue");
		expect(lines[0]?.winner).toBe("blue");
	});

	it("mirrors with the sides swapped", () => {
		const { lines } = classify([game("g", "B", "poke", "engage")], champions);
		expect(lines[0]?.rows.get("collapseVsSiege")?.side).toBe("red");
		expect(lines[0]?.favoured).toBe("red");
	});

	it("does not count a row both sides have: it cancels out", () => {
		const { lines } = classify([game("g", "A", "pick", "pick")], champions);
		expect(lines[0]?.rows.has("ambushVsBlind")).toBe(false);
		expect(lines[0]?.favoured).toBeNull();
	});

	it("finds pick over a blind team when only one side has it", () => {
		const { lines } = classify([game("g", "B", "plain", "pick")], champions);
		expect(lines[0]?.rows.get("ambushVsBlind")?.side).toBe("red");
	});

	it("leaves out and counts a game with an unknown champion or a role nobody played", () => {
		const { lines, skipped } = classify(
			[
				game("unknown", "A", "missing", "poke"),
				game("short", "A", "engage", "poke", "support"),
				game("even", "A", "plain", "plain"),
			],
			champions,
		);
		expect(skipped).toBe(2);
		expect(lines).toHaveLength(1);
		expect(lines[0]?.favoured).toBeNull();
	});

	it("counts the favoured side's wins against what the teams' strength expected", () => {
		const { lines } = classify(
			[
				game("1", "A", "engage", "poke"),
				game("2", "B", "engage", "poke"),
				game("3", "A", "poke", "engage"),
				game("4", "B", "poke", "engage"),
			],
			champions,
		);
		const { pooled, rows } = proTable(lines);
		expect(pooled.games).toBe(4);
		expect(pooled.wins).toBe(2);
		expect(rows.get("collapseVsSiege")?.primary.games).toBe(4);
		// Even teams on both sides: the excess is about zero.
		expect(abs(summary(pooled).excess)).toBeLessThan(10);
	});

	it("gives the Wilson interval of the rate and the normal one of the excess", () => {
		const s = summary({ games: 100, wins: 50, expected: 50, variance: 25 });
		expect(s.rate).toBe(50);
		expect(s.low).toBeCloseTo(40.38, 2);
		expect(s.high).toBeCloseTo(59.62, 2);
		expect(s.excess).toBe(0);
		expect(s.excessLow).toBeCloseTo(-9.8, 6);
		expect(s.excessHigh).toBeCloseTo(9.8, 6);
	});

	it("classifies every 2026 game of the six leagues", () => {
		const { lines, skipped } = proLines();
		expect(skipped).toBe(0);
		expect(lines).toHaveLength(2378);
	});
});

describe("P3 · the kit traits separate the pro compositions (#1251)", () => {
	const sides = proLines().lines.flatMap(({ sides }) => [
		sides.blue,
		sides.red,
	]);
	const share = (test: (side: (typeof sides)[number]) => boolean) =>
		(sides.filter(test).length * 100) / sides.length;

	it("engage leads fewer teams than with the traits of plan 41 (46.1 %)", () => {
		expect(share((s) => s.primary === "collapse")).toBeLessThan(46);
	});

	it("fewer teams are blind than with the traits of plan 41 (84.1 %)", () => {
		expect(share((s) => s.blind)).toBeLessThan(84);
	});
});

describe("P2 · the pro measure is a golden of the content (plan 41)", () => {
	it("gives the same table for the same content", () => {
		assertGolden("pro-crossings", 2026, proCrossingFacts(), undefined, {
			sim: SIM_VERSION,
			content: loadRealContent().version,
		});
	});
});
