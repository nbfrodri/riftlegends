import {
	type MatchContent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { min } from "../math";
import { edge } from "./contests/edge";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { playGame } from "./play";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState } from "./state";

// Skirmishing of plan 34 (#908): N10, N11, N15 and N16. Forge plays blue and
// shoal red on the fictional content.

type Contest = "lane" | "jungle" | "fight" | "objective" | "siege";
type Attribute = "skirmishing" | "teamfight";

/** The content with each listed player's `attribute`. */
const setting = (
	attribute: Attribute,
	values: Readonly<Record<string, number>>,
	base: MatchContent = fictionalMatchContent,
): MatchContent => ({
	...base,
	players: base.players.map((p) =>
		p.id in values
			? {
					...p,
					attributes: { ...p.attributes, [attribute]: values[p.id] ?? 0 },
				}
			: p,
	),
});
/** Every player of both teams with the same value. */
const everyone = (value: number) =>
	Object.fromEntries(
		["forge", "shoal"].flatMap((team) =>
			ROLES.map((role) => [`${team}-${role}`, value]),
		),
	);
/** Both attributes of every player at 50, then the listed changes. */
const content = (
	skirmishing: Readonly<Record<string, number>> = {},
	teamfight: Readonly<Record<string, number>> = {},
) =>
	setting(
		"teamfight",
		{ ...everyone(50), ...teamfight },
		setting("skirmishing", { ...everyone(50), ...skirmishing }),
	);

const stateOf = (match: MatchContent, minute: number): MatchState => ({
	...createMatch(matchSetup({ match })),
	minute,
});

/** `state` with `roles` of `side` down for the whole minute. */
const without = (
	state: MatchState,
	side: Side,
	roles: readonly Role[],
): MatchState => {
	const at = gameSecond(state.minute, 0);
	return {
		...state,
		[side]: {
			...state[side],
			players: {
				...state[side].players,
				...Object.fromEntries(
					roles.map((role) => [
						role,
						{ respawnAt: at + 1000, diedAt: at - 5, busyUntil: at - 5 },
					]),
				),
			},
		},
	};
};

const at = (state: MatchState) => gameSecond(state.minute, 10);
const resultOf = (state: MatchState, contest: Contest) =>
	edge(state, contest, {}, "mid", at(state));
const chanceIn = (state: MatchState, contest: Contest) =>
	resultOf(state, contest).blue;
const pointsOf = (state: MatchState, contest: Contest, key: Attribute) =>
	resultOf(state, contest).causes.find((c) => c.key === key)?.points ?? 0;
const keysOf = (state: MatchState, contest: Contest) =>
	resultOf(state, contest).causes.map((c) => c.key);

/** Ganks are played up to minute 14. */
const GANK = 8;
/** A fight in the mid phase (teamfight 60 %) and one in the late (100 %). */
const MID = 20;
const LATE = 30;

describe("N10 · skirmishing counts in ganks", () => {
	const gank = (skirmishing: Record<string, number>) =>
		stateOf(content(skirmishing), GANK);

	it("a jungler with more skirmishing wins more ganks", () => {
		expect(chanceIn(gank({ "forge-jungle": 80 }), "jungle")).toBeGreaterThan(
			chanceIn(gank({ "forge-jungle": 40 }), "jungle"),
		);
		expect(
			pointsOf(gank({ "forge-jungle": 80 }), "jungle", "skirmishing"),
		).toBeGreaterThan(0);
		expect(
			pointsOf(gank({ "shoal-jungle": 80 }), "jungle", "skirmishing"),
		).toBeLessThan(0);
	});

	it("counts each living player by his weight in the jungle contest", () => {
		// Ganks weigh the jungler 4,000, the support 2,000 and the ADC 1,000.
		const points = (role: Role) =>
			pointsOf(gank({ [`forge-${role}`]: 100 }), "jungle", "skirmishing");
		expect(points("support")).toBe(2 * points("bot"));
		expect(points("jungle")).toBe(4 * points("bot"));
	});

	it("a jungler who is down adds nothing", () => {
		const down = (value: number) =>
			without(gank({ "forge-jungle": value }), "blue", ["jungle"]);
		expect(chanceIn(down(100), "jungle")).toBe(chanceIn(down(0), "jungle"));
		// The jungler's share of the presence still counts as 0 for his side.
		expect(pointsOf(down(100), "jungle", "skirmishing")).toBe(
			pointsOf(down(0), "jungle", "skirmishing"),
		);
	});

	it("does not count in lanes, objectives or sieges", () => {
		for (const contest of ["lane", "objective", "siege"] as const) {
			for (const minute of [GANK, MID, LATE]) {
				const forge = (value: number) =>
					stateOf(
						content(
							Object.fromEntries(ROLES.map((r) => [`forge-${r}`, value])),
						),
						minute,
					);
				expect(keysOf(forge(90), contest)).not.toContain("skirmishing");
				expect(chanceIn(forge(90), contest)).toBe(chanceIn(forge(10), contest));
			}
		}
	});
});

describe("N11 · a small fight counts skirmishing instead of teamfight", () => {
	/** A fight at `minute` with these players down on each side. */
	const fight = (
		down: { blue?: Role[]; red?: Role[] },
		skirmishing: Record<string, number> = {},
		teamfight: Record<string, number> = {},
		minute = MID,
	) =>
		without(
			without(
				stateOf(content(skirmishing, teamfight), minute),
				"blue",
				down.blue ?? [],
			),
			"red",
			down.red ?? [],
		);
	const forge = (value: number) =>
		Object.fromEntries(ROLES.map((role) => [`forge-${role}`, value]));
	const small = [
		{ blue: ["bot", "support"], red: ["bot", "support"] },
		{ blue: ["top"], red: ["top", "jungle", "mid"] },
		{ blue: ["top", "jungle"], red: ["bot", "support"] },
		{ red: ["top", "jungle", "mid", "bot"] },
	] satisfies { blue?: Role[]; red?: Role[] }[];
	const big = [
		{},
		{ red: ["top"] },
		{ blue: ["support"], red: ["mid"] },
	] satisfies { blue?: Role[]; red?: Role[] }[];

	it("with 3 or fewer up on the shorter side (4 against 2 is small)", () => {
		for (const down of small) {
			for (const minute of [MID, LATE]) {
				const state = fight(down, forge(80), forge(30), minute);
				expect(keysOf(state, "fight")).toContain("skirmishing");
				expect(keysOf(state, "fight")).not.toContain("teamfight");
				expect(chanceIn(fight(down, forge(80), {}, minute), "fight")).toBe(
					chanceIn(fight(down, forge(80), forge(0), minute), "fight"),
				);
				// Four against two is won on numbers alone: read the cause.
				expect(
					pointsOf(fight(down, forge(80), {}, minute), "fight", "skirmishing"),
				).toBeGreaterThan(
					pointsOf(fight(down, forge(40), {}, minute), "fight", "skirmishing"),
				);
			}
		}
	});

	it("with 4 or 5 on each side, teamfight as before (5 against 4 is big)", () => {
		for (const down of big) {
			for (const minute of [MID, LATE]) {
				const state = fight(down, forge(80), forge(30), minute);
				expect(keysOf(state, "fight")).toContain("teamfight");
				expect(keysOf(state, "fight")).not.toContain("skirmishing");
				expect(chanceIn(fight(down, forge(100), {}, minute), "fight")).toBe(
					chanceIn(fight(down, forge(0), {}, minute), "fight"),
				);
			}
		}
	});

	it("the whole weight of teamfight passes, the phase's too", () => {
		// Three against three: top, jungle and mid up, 6,000 of the fight's
		// 10,000. Teamfight weighs 100 % in the fight, 60 % in the mid phase
		// and 100 % in the late one.
		const three = {
			blue: ["bot", "support"],
			red: ["bot", "support"],
		} satisfies {
			blue: Role[];
			red: Role[];
		};
		for (const minute of [MID, LATE]) {
			const skirmish = pointsOf(
				fight(three, forge(80), {}, minute),
				"fight",
				"skirmishing",
			);
			const teamfight = pointsOf(
				fight({}, {}, forge(80), minute),
				"fight",
				"teamfight",
			);
			expect(skirmish).toBeGreaterThan(0);
			expect(skirmish * 10_000).toBe(teamfight * 6000);
		}
		const mid = pointsOf(
			fight(three, forge(80), {}, MID),
			"fight",
			"skirmishing",
		);
		const late = pointsOf(
			fight(three, forge(80), {}, LATE),
			"fight",
			"skirmishing",
		);
		expect(mid * 200).toBe(late * 160);
	});

	it("a small siege still counts teamfight", () => {
		const down = { blue: ["top", "jungle"], red: ["top", "jungle"] } satisfies {
			blue: Role[];
			red: Role[];
		};
		const state = fight(down, forge(80), forge(30));
		expect(keysOf(state, "siege")).toContain("teamfight");
		expect(keysOf(state, "siege")).not.toContain("skirmishing");
	});
});

describe("N15 · monotonicity and symmetry (D5)", () => {
	const values = fc.array(fc.integer({ min: 0, max: 100 }), {
		minLength: 10,
		maxLength: 10,
	});
	const contest = fc.constantFrom<Contest>(
		"lane",
		"jungle",
		"fight",
		"objective",
		"siege",
	);
	const minute = fc.integer({ min: 2, max: 40 });
	const roles = fc.subarray([...ROLES]);
	/** Both sides' skirmishing and teamfight from 10 values each. */
	const valued = (skirmishing: number[], teamfight: number[]) => {
		const of = (list: number[]) =>
			Object.fromEntries(
				["forge", "shoal"].flatMap((team, t) =>
					ROLES.map((role, i) => [`${team}-${role}`, list[t * 5 + i] ?? 0]),
				),
			);
		return content(of(skirmishing), of(teamfight));
	};

	it("more skirmishing for a living player never lowers his side's chance", () => {
		fc.assert(
			fc.property(
				values,
				values,
				fc.integer({ min: 0, max: 9 }),
				fc.integer({ min: 1, max: 100 }),
				roles,
				roles,
				contest,
				minute,
				(
					skirmishing,
					teamfight,
					index,
					more,
					downBlue,
					downRed,
					name,
					when,
				) => {
					const raised = skirmishing.map((v, i) =>
						i === index ? min(100, v + more) : v,
					);
					const chance = (list: number[]) =>
						chanceIn(
							without(
								without(
									stateOf(valued(list, teamfight), when),
									"blue",
									downBlue,
								),
								"red",
								downRed,
							),
							name,
						);
					if (index < 5)
						expect(chance(raised)).toBeGreaterThanOrEqual(chance(skirmishing));
					else expect(chance(raised)).toBeLessThanOrEqual(chance(skirmishing));
				},
			),
			{ numRuns: 150 },
		);
	});

	it("one more player up never lowers his side's chance, whatever his skirmishing and teamfight", () => {
		fc.assert(
			fc.property(
				values,
				values,
				roles,
				roles,
				fc.constantFrom(...ROLES),
				contest,
				minute,
				fc.boolean(),
				(
					skirmishing,
					teamfight,
					downBlue,
					downRed,
					extra,
					name,
					when,
					forBlue,
				) => {
					const state = without(
						without(
							stateOf(valued(skirmishing, teamfight), when),
							"blue",
							downBlue,
						),
						"red",
						downRed,
					);
					const side = forBlue ? "blue" : "red";
					const before = chanceIn(without(state, side, [extra]), name);
					const after = chanceIn(state, name);
					if (forBlue) expect(after).toBeGreaterThanOrEqual(before);
					else expect(after).toBeLessThanOrEqual(before);
				},
			),
			{ numRuns: 300 },
		);
	});

	it("inverting the sides inverts the chance", () => {
		fc.assert(
			fc.property(
				values,
				values,
				roles,
				roles,
				contest,
				minute,
				(skirmishing, teamfight, downBlue, downRed, name, when) => {
					const base = stateOf(valued(skirmishing, teamfight), when);
					const twins = (state: MatchState, from: Side): MatchState => ({
						...state,
						blue: state[from],
						red: state[from],
						context: {
							...state.context,
							blue: state.context[from],
							red: state.context[from],
						},
					});
					const play = (from: Side, blue: Role[], red: Role[]) =>
						chanceIn(
							without(without(twins(base, from), "blue", blue), "red", red),
							name,
						);
					expect(
						play("blue", downBlue, downRed) + play("blue", downRed, downBlue),
					).toBe(10_000);
				},
			),
			{ numRuns: 150 },
		);
	});
});

describe("N16 · the breakdown names it", () => {
	it("gives ganks and small fights the cause skirmishing, and big fights none", () => {
		const { events } = playGame(
			matchSetup({
				match: content(
					{ "forge-jungle": 95, "shoal-jungle": 20 },
					Object.fromEntries(ROLES.map((r) => [`forge-${r}`, 70])),
				),
			}),
		);
		const ganks = events.filter((e) => e.kind === "gank" && !e.down);
		expect(ganks.length).toBeGreaterThan(0);
		for (const event of ganks) {
			expect(event.causes.map((c) => c.key)).toContain("skirmishing");
		}
		for (const event of events.filter((e) => e.kind === "lane")) {
			expect(event.causes.map((c) => c.key)).not.toContain("skirmishing");
		}
		for (const event of events.filter((e) => e.kind === "fight")) {
			const up = (side: Side) => 5 - (event.down?.[side].length ?? 0);
			const small = min(up("blue"), up("red")) <= 3;
			const keys = event.causes.map((c) => c.key);
			if (!small) expect(keys).not.toContain("skirmishing");
			else expect(keys).not.toContain("teamfight");
		}
	});
});
