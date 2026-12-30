import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { withBaron } from "../fixtures/baron";
import { withIdentities } from "../fixtures/identities";
import { matchSetup } from "../fixtures/setup";
import { gameSecond } from "../player-state";
import { createMatch, type MatchState } from "../state";
import { edge } from "./edge";

const goldPoints = (state: MatchState) =>
	edge(state, "fight").causes.find((c) => c.key === "gold")?.points ?? 0;

const withGold = (minute: number, blue: number, red: number): MatchState => {
	const state = createMatch(matchSetup());
	const paid = (gold: number) => [gold, gold, gold, gold, gold];
	return {
		...state,
		minute,
		blue: { ...state.blue, paid: paid(blue) },
		red: { ...state.red, paid: paid(red) },
	};
};

it("has no gold cause with equal gold", () => {
	expect(goldPoints(withGold(10, 1000, 1000))).toBe(0);
});

it("favours the side with more gold, and mirrors for the other", () => {
	const lead = goldPoints(withGold(10, 3000, 1000));
	expect(lead).toBeGreaterThan(0);
	expect(goldPoints(withGold(10, 1000, 3000))).toBe(-lead);
});

it("weighs the same gap less when both teams are complete", () => {
	const early = goldPoints(withGold(10, 3000, 1000));
	const late = goldPoints(withGold(35, 20_000, 18_000));
	expect(late).toBeLessThan(early);
});

it("weighs the same lead by the kind of contest (#1926)", () => {
	const state = withGold(25, 8200, 7800);
	const points = (contest: Parameters<typeof edge>[1]) =>
		edge(state, contest, {}, "mid").causes.find((c) => c.key === "gold")
			?.points ?? 0;
	const lane = points("lane");
	expect(lane).toBeGreaterThan(0);
	expect(points("jungle")).toBe(lane);
	// The pros' slopes over the engine's unit: 57.0, 61.9 and 49.3 million
	// against the 10 of a lane.
	expect(points("fight")).toBe((lane * 570) / 100);
	expect(points("objective")).toBe((lane * 619) / 100);
	expect(points("siege")).toBe((lane * 493) / 100);
});

it("the baron helps the siege to its last second, not to the start of its last minute (#2073)", () => {
	// Blue took it 26 s into minute 30.
	const on = withBaron({ ...createMatch(matchSetup()), minute: 33 }, 33);
	const baron = on.objectives.baron + 26;
	const state = { ...on, objectives: { ...on.objectives, baron } };
	const helps = (at: number) =>
		edge(state, "siege", {}, undefined, at).causes.some(
			({ key }) => key === "baron",
		);
	const ends = gameSecond(33, 26);
	expect(helps(ends - 19)).toBe(true);
	expect(helps(ends - 1)).toBe(true);
	expect(helps(ends)).toBe(false);
});

describe("C7 · the composition's own causes in each contest (#350)", () => {
	const { draft, match, blue, red } = matchSetup();
	const ours = new Set(Object.values(blue.roles));
	const theirs = new Set(Object.values(red.roles));
	/**
	 * Blue deals only magic damage and locks red's carries down; red is mixed, a
	 * wall of frontline and immobile carries. Neither has a game plan, so the
	 * coherence and the crossings stay out of it (#351).
	 */
	const state = createMatch(
		matchSetup({
			draft: {
				...draft,
				champions: draft.champions.map((c) =>
					ours.has(c.id)
						? {
								...c,
								split: [0, 100, 0],
								ccKinds: ["targeted"],
								archetypes: ["engage"],
								kit: [],
							}
						: theirs.has(c.id)
							? { ...c, split: [50, 50, 0], archetypes: ["carry"], kit: [] }
							: c,
				),
			},
			match: {
				...match,
				champions: match.champions.map((c) =>
					ours.has(c.id)
						? { ...c, cc: 9, frontline: 0, mobility: 5 }
						: theirs.has(c.id)
							? { ...c, frontline: 10, mobility: 1 }
							: c,
				),
			},
		}),
	);
	const causeOf = (contest: Parameters<typeof edge>[1], key: string) =>
		edge(
			state,
			contest,
			{},
			contest === "lane" ? "mid" : undefined,
		).causes.find((c) => c.key === key)?.points;

	it("scores the damage profile in fights, objectives and sieges", () => {
		for (const contest of ["fight", "objective", "siege"] as const) {
			expect(causeOf(contest, "damage")).toBe(-30_000);
		}
		expect(causeOf("lane", "damage")).toBeUndefined();
		expect(causeOf("jungle", "damage")).toBeUndefined();
	});

	it("scores the lockdown on immobile carries in fights only", () => {
		expect(causeOf("fight", "lockdown")).toBe(30_000);
		for (const contest of ["objective", "siege", "lane", "jungle"] as const) {
			expect(causeOf(contest, "lockdown")).toBeUndefined();
		}
	});

	/** Physical damage by type, with no split: no frontline anywhere to punish it. */
	const physicalOnly = ({
		split: _,
		...c
	}: (typeof draft.champions)[number]) => ({
		...withoutTank(c),
		damage: "physical" as const,
	});
	/** A tank counts as frontline 6 at least. */
	const withoutTank = (c: (typeof draft.champions)[number]) => ({
		...c,
		archetypes: c.archetypes.filter((a) => a !== "tank"),
	});

	it("drops the generic mixed-damage factor: a single type alone is neutral", () => {
		const physical = createMatch(
			matchSetup({
				draft: {
					...draft,
					champions: draft.champions.map((c) =>
						ours.has(c.id) ? physicalOnly(c) : withoutTank(c),
					),
				},
				match: {
					...match,
					champions: match.champions.map((c) => ({ ...c, frontline: 0 })),
				},
			}),
		);
		for (const side of ["blue", "red"] as const) {
			const damage = physical.context[side].profile.contests.fight.causes.find(
				(c) => c.key === "damage",
			);
			expect(damage?.points ?? 0).toBe(0);
		}
		expect(
			edge(physical, "fight").causes.find((c) => c.key === "damage"),
		).toBeUndefined();
	});
});

describe("the phases follow the clock of the game (#1905)", () => {
	const peaking = (power: "early" | "mid" | "late") =>
		Object.fromEntries(ROLES.map((role) => [role, { power }]));
	const ours = (own: "early" | "mid", rival: "mid" | "late", from: number) => {
		const state = createMatch(
			withIdentities(matchSetup(), peaking(own), peaking(rival)),
		);
		// Simulation minute 1 is played from 0:00 to 1:00.
		return edge({ ...state, minute: from + 1 }, "fight").causes.find(
			(c) => c.key === "power",
		)?.points;
	};

	it("keeps an early composition's edge over a mid one until 14:00", () => {
		expect(ours("early", "mid", 13)).toBe(ours("early", "mid", 0));
		expect(ours("early", "mid", 13)).toBeGreaterThan(0);
		expect(ours("early", "mid", 14)).toBeLessThan(0);
	});

	it("keeps a mid composition's edge over a late one until 26:00", () => {
		expect(ours("mid", "late", 25)).toBe(ours("mid", "late", 14));
		expect(ours("mid", "late", 25)).toBeGreaterThan(0);
		expect(ours("mid", "late", 26)).toBeLessThan(0);
	});
});
