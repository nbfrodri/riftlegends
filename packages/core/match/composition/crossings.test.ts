import { ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { abs } from "../../math";
import {
	CROSSING_ROWS,
	type CrossingSide,
	compCoherence,
	compIdentity,
	crossingSide,
} from "./crossings";
import type { IdentityChampion, IdentityId } from "./identities";

type Contest = Parameters<typeof compIdentity>[2];
type Phase = Parameters<typeof compIdentity>[3];

const side = (change: Partial<CrossingSide> = {}): CrossingSide => ({
	primary: null,
	secondary: null,
	complete: true,
	protectors: 0,
	sideLanes: false,
	blind: false,
	...change,
});
const as = (primary: IdentityId, change: Partial<CrossingSide> = {}) =>
	side({ primary, protectors: primary === "backline" ? 1 : 0, ...change });

/** Blue's edge for a crossing in a contest and phase. */
const edgeOf = (
	blue: CrossingSide,
	red: CrossingSide,
	contest: Contest,
	phase: Phase = "mid",
) => compIdentity(blue, red, contest, phase).points;

const CONTESTS = ["lane", "jungle", "fight", "objective", "siege"] as const;
const PHASES = ["early", "mid", "late"] as const;

/** Blue's edge in every contest of a phase, in `CONTESTS` order. */
const row = (blue: CrossingSide, red: CrossingSide, phase: Phase = "mid") =>
	CONTESTS.map((contest) => edgeOf(blue, red, contest, phase));

describe("C7 · each identity crossing gives its points in its contests (#351)", () => {
	it("engage over poke: 4.5 points in fights and objectives", () => {
		for (const phase of PHASES) {
			expect(row(as("collapse"), as("siege"), phase)).toEqual([
				0, 0, 45_000, 45_000, 0,
			]);
		}
	});

	it("poke over front-to-back: 3 points in objectives and sieges", () => {
		expect(row(as("siege"), as("backline"))).toEqual([0, 0, 0, 30_000, 30_000]);
	});

	it("front-to-back over engage: 1.5 points in fights and objectives, the pro ceiling (plan 41, D3)", () => {
		expect(row(as("backline"), as("collapse"))).toEqual([
			0, 0, 15_000, 15_000, 0,
		]);
	});

	it("front-to-back over dive: 2 points in fights with one protector, 4 with two or more", () => {
		expect(row(as("backline"), as("dive"))).toEqual([0, 0, 20_000, 0, 0]);
		for (const protectors of [2, 3]) {
			expect(row(as("backline", { protectors }), as("dive"))).toEqual([
				0, 0, 40_000, 0, 0,
			]);
		}
	});

	it("dive over poke: 3 points in fights", () => {
		expect(row(as("dive"), as("siege"))).toEqual([0, 0, 30_000, 0, 0]);
	});

	it("split over a grouped team: 3 points in sieges, none when the rival top and mid hold both side lanes", () => {
		for (const rival of ["collapse", "backline", "siege"] as const) {
			expect(row(as("sidelanes"), as(rival))).toEqual([0, 0, 0, 0, 30_000]);
			expect(row(as("sidelanes"), as(rival, { sideLanes: true }))).toEqual([
				0, 0, 0, 0, 0,
			]);
		}
		expect(row(as("sidelanes"), as("dive"))).toEqual([0, 0, 0, 0, 0]);
	});

	it("pick over split: 3 points in fights and objectives from the mid game", () => {
		expect(row(as("ambush"), as("sidelanes"), "early")).toEqual([
			0, 0, 0, 0, 0,
		]);
		for (const phase of ["mid", "late"] as const) {
			expect(row(as("ambush"), as("sidelanes"), phase)).toEqual([
				0, 0, 30_000, 30_000, 0,
			]);
		}
	});

	it("pick over a blind team: 2 points in objectives from the mid game, also against no identity", () => {
		for (const rival of [side({ blind: true }), as("dive", { blind: true })]) {
			expect(row(as("ambush"), rival, "early")).toEqual([0, 0, 0, 0, 0]);
			expect(row(as("ambush"), rival, "late")).toEqual([0, 0, 0, 20_000, 0]);
		}
		// Vision on the rival, or a kit it does not know, closes the ambush.
		expect(row(as("ambush"), as("dive"), "late")).toEqual([0, 0, 0, 0, 0]);
	});

	it("pick over a blind split team keeps the 3 points of the split row", () => {
		expect(row(as("ambush"), as("sidelanes", { blind: true }))).toEqual([
			0, 0, 30_000, 30_000, 0,
		]);
	});

	it("tempo over scaling in the early game and scaling over tempo in the late one: 4 points in objectives and sieges", () => {
		const tempo = as("earlyTempo");
		const scaling = as("lateScaling");
		expect(row(tempo, scaling, "early")).toEqual([0, 0, 0, 40_000, 40_000]);
		expect(row(tempo, scaling, "mid")).toEqual([0, 0, 0, 0, 0]);
		expect(row(tempo, scaling, "late")).toEqual([0, 0, 0, -40_000, -40_000]);
	});

	it("every other pair, the same identity on both sides and no identity are neutral", () => {
		const ids = [
			"ambush",
			"backline",
			"collapse",
			"dive",
			"earlyTempo",
			"lateScaling",
			"sidelanes",
			"siege",
		] as const;
		for (const id of ids) {
			for (const phase of PHASES) {
				expect(row(as(id), as(id), phase)).toEqual([0, 0, 0, 0, 0]);
			}
		}
		expect(row(side(), as("siege"))).toEqual([0, 0, 0, 0, 0]);
		expect(row(as("siege"), as("collapse"))).toEqual([
			0, 0, -45_000, -45_000, 0,
		]);
		expect(row(as("collapse"), as("dive"))).toEqual([0, 0, 0, 0, 0]);
	});

	it("tells which rows apply, from each side", () => {
		const result = compIdentity(as("collapse"), as("siege"), "fight", "early");
		expect(result.blue.crossings).toEqual([
			{
				row: "collapseVsSiege",
				identity: "collapse",
				rival: "siege",
				weight: 10_000,
				points: 45_000,
			},
		]);
		expect(result.blue.points).toBe(45_000);
		expect(result.red).toEqual({ crossings: [], points: 0 });
	});

	it("zeroes one row on request and keeps the rest", () => {
		const blue = as("collapse", { secondary: "dive" });
		const red = as("siege");
		expect(compIdentity(blue, red, "fight", "mid").points).toBe(
			// 75 % of 4.5 points and 25 % of 3.
			33_750 + 7500,
		);
		expect(
			compIdentity(blue, red, "fight", "mid", "collapseVsSiege").points,
		).toBe(7500);
		expect(CROSSING_ROWS).toHaveLength(10);
	});
});

describe("C7 · weights of the primary and secondary identities (#351)", () => {
	it("a lone primary weighs 100 %, a primary with a secondary 75 % and 25 %", () => {
		expect(edgeOf(as("collapse"), as("siege"), "fight")).toBe(45_000);
		expect(
			edgeOf(as("collapse", { secondary: "backline" }), as("siege"), "fight"),
		).toBe(33_750);
		expect(
			edgeOf(as("backline", { secondary: "collapse" }), as("siege"), "fight"),
		).toBe(11_250);
	});

	it("weighs each crossing by the product of both weights", () => {
		// 25 % engage against 25 % poke: 6.25 % of 4.5 points.
		expect(
			edgeOf(
				as("dive", { secondary: "collapse" }),
				as("backline", { secondary: "siege" }),
				"fight",
			),
		).toBe(
			// Blue: dive over poke, 75 % × 25 % of 3 points, and engage over poke,
			// 25 % × 25 % of 4.5: 8,437.5, rounded to the even 8,438. Red:
			// front-to-back over dive, 75 % × 75 % of 2 (one protector), and over
			// engage, 75 % × 25 % of 1.5: 14,062.5, rounded to the even 14,062.
			8438 - 14_062,
		);
	});

	it("caps the crossing at 4.5 points each way", async () => {
		await fc.assert(
			fc.property(sideArb, sideArb, contestArb, phaseArb, (blue, red, c, p) => {
				expect(abs(compIdentity(blue, red, c, p).points)).toBeLessThanOrEqual(
					45_000,
				);
			}),
		);
	});
});

describe("C7 · coherence of a complete composition (#351)", () => {
	it("a complete team with a primary identity adds 2.5 points over one without", () => {
		expect(compCoherence(as("siege"), side()).points).toBe(25_000);
		expect(compCoherence(side(), as("dive")).points).toBe(-25_000);
	});

	it("is neutral when both or neither have one, and for a partial team", () => {
		expect(compCoherence(as("siege"), as("dive")).points).toBe(0);
		expect(compCoherence(side(), side()).points).toBe(0);
		expect(compCoherence(as("siege", { complete: false }), side()).points).toBe(
			0,
		);
	});
});

const IDS = [
	"ambush",
	"backline",
	"collapse",
	"dive",
	"earlyTempo",
	"lateScaling",
	"sidelanes",
	"siege",
] as const;
const sideArb = fc
	.record({
		primary: fc.option(fc.constantFrom(...IDS), { nil: null }),
		secondary: fc.option(fc.constantFrom(...IDS), { nil: null }),
		complete: fc.boolean(),
		protectors: fc.nat(5),
		sideLanes: fc.boolean(),
		blind: fc.boolean(),
	})
	.map((s) => ({
		...s,
		// A secondary needs a different primary.
		secondary:
			s.primary === null || s.secondary === s.primary ? null : s.secondary,
	}));
const contestArb = fc.constantFrom(...CONTESTS);
const phaseArb = fc.constantFrom(...PHASES);

describe("C8 · mirror of the crossing and the coherence (#351)", () => {
	it("swapping sides swaps the points", async () => {
		await fc.assert(
			fc.property(sideArb, sideArb, contestArb, phaseArb, (blue, red, c, p) => {
				const points = compIdentity(blue, red, c, p).points;
				expect(compIdentity(red, blue, c, p).points).toBe(-points || 0);
				const coherence = compCoherence(blue, red).points;
				expect(compCoherence(red, blue).points).toBe(-coherence || 0);
				expect(abs(coherence)).toBeLessThanOrEqual(25_000);
			}),
		);
	});
});

const champion = (
	change: Partial<IdentityChampion> = {},
): IdentityChampion => ({
	id: "x",
	archetypes: ["carry"],
	power: "mid",
	kit: [],
	ccKinds: [],
	...change,
});
const team = (
	change: Partial<Record<Role, Partial<IdentityChampion>>>,
): Record<Role, IdentityChampion> =>
	Object.fromEntries(
		ROLES.map((role) => [role, champion({ id: role, ...change[role] })]),
	) as Record<Role, IdentityChampion>;

describe("C8 · what the crossing reads of a lineup (#351)", () => {
	it("detects the identities with the shared detector", () => {
		const poke = crossingSide(
			team({
				mid: { archetypes: ["poke"], kit: ["siege"] },
				bot: { archetypes: ["poke", "carry"] },
				support: { archetypes: ["poke"] },
			}),
		);
		expect(poke).toMatchObject({
			primary: "siege",
			secondary: null,
			complete: true,
		});
	});

	it("counts the protectors: peel, disengage or enchanter", () => {
		const backline = crossingSide(
			team({
				top: { archetypes: ["tank"] },
				jungle: { kit: ["disengage"] },
				mid: { kit: ["enchanter"] },
				support: { archetypes: ["peel"] },
			}),
		);
		expect(backline.protectors).toBe(3);
	});

	it("knows whether top and mid can hold both side lanes", () => {
		const both = (
			top: Partial<IdentityChampion>,
			mid: Partial<IdentityChampion>,
		) => crossingSide(team({ top, mid })).sideLanes;
		expect(both({ archetypes: ["splitpush"] }, { kit: ["duel"] })).toBe(true);
		expect(both({ kit: ["duel"] }, { kit: ["duel"] })).toBe(true);
		expect(both({ archetypes: ["splitpush"] }, {})).toBe(false);
	});

	it("is blind only with five known kits and none with vision", () => {
		expect(crossingSide(team({})).blind).toBe(true);
		expect(crossingSide(team({ support: { kit: ["vision"] } })).blind).toBe(
			false,
		);
		expect(crossingSide(team({ jungle: { kit: undefined } })).blind).toBe(
			false,
		);
	});
});
