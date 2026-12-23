import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import pro from "../content/real/pro-champions.json";
import plays from "../content/real/pro-plays.json";
import { CONTEST_IDS } from "../rng/scopes";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import {
	GANK_BOOST,
	gankGoesOn,
	meleeWeight,
	meleeWeighted,
	mobilityWeight,
	towerWeight,
} from "./attribution/champion-weights";
import { fightVictims, gankVictim, huntVictim } from "./attribution/victim";
import type { Contest } from "./contests/contest";
import { DIVE_BOOST, diveGoesOn } from "./contests/dive";
import { LANE_CONTESTS } from "./contests/lane";
import { markUnderTower } from "./contests/under-tower";
import { matchSetup } from "./fixtures/setup";
import { plannedChance } from "./initiative";
import { matchContests, playMatch } from "./loop";
import { gankLane, VARIABLE } from "./schedule";
import { createMatch, type MatchState } from "./state";

// #1548 (user, 14-12): a laner of mobility 7-10 dies ×0.86 as often as one
// of 0-6 in the ganks and under his tower, and a melee support ×1.38 as often
// as a ranged one in the fights, as the pros per pick. They weigh who dies,
// keeping each role's total over the pros' picks; each marks its event.

const LANERS = ["top", "mid", "bot", "support"] as const;
const NO_TRADES = { ...VARIABLE, gankTrades: false };
const DRAWS = 20_000;

/** `got` within `by` of `want`, without `Math` (core lint). */
const near = (got: number, want: number, by: number) => {
	expect(got).toBeGreaterThan(want - by);
	expect(got).toBeLessThan(want + by);
};
const base = lazy(() => ({ ...createMatch(matchSetup()), minute: 8 }));

/** `state` with the champions of `side` as mobile or melee as given. */
function withChampions(
	state: MatchState,
	side: Side,
	{
		mobility = {},
		melee = {},
	}: {
		mobility?: Partial<Record<Role, number>>;
		melee?: Partial<Record<Role, boolean>>;
	},
): MatchState {
	const own = state.context[side];
	return {
		...state,
		context: {
			...state.context,
			[side]: {
				...own,
				mobility: { ...own.mobility, ...mobility },
				melee: { ...own.melee, ...melee },
			},
		},
	};
}

/** Every role of `side` of this mobility. */
const allOf = (mobility: number) =>
	Object.fromEntries(ROLES.map((role) => [role, mobility]));

/**
 * Expected deaths of a support of draw weight `weight` (per 10,000) per side
 * in the pros' moments of two deaths or more, drawing who dies without
 * repeating by the pros' fight deaths of each role.
 */
function supportDeaths(weight: number) {
	const others = [7689, 8173, 7120, 6597];
	const support = (7653 * weight) / 10_000;
	/** Chance the support is not among `k` draws from `left` and him. */
	const missed = (left: readonly number[], k: number): number =>
		k === 0
			? 1
			: left.reduce(
					(sum, w, i) =>
						sum +
						(w / (left.reduce((a, b) => a + b, 0) + support)) *
							missed(
								left.filter((_, j) => j !== i),
								k - 1,
							),
					0,
				);
	const sides = [0, 0, 0, 0, 0, 0];
	for (const table of [plays.trades, plays.earlyTrades])
		for (const [index, row] of table.entries())
			for (const [other, moments] of row.entries()) {
				if (index + 1 + other < 2) continue;
				sides[index + 1] = (sides[index + 1] ?? 0) + moments;
				if (other > 0) sides[other] = (sides[other] ?? 0) + moments;
			}
	return sides.reduce(
		(sum, moments, k) => sum + moments * (1 - missed(others, k)),
		0,
	);
}

/** How many of `draws` are `role`. */
const count = (draws: readonly (Role | undefined)[], role: Role) =>
	draws.filter((drawn) => drawn === role).length;

describe("#1548 · the weights by mobility and range", () => {
	// The tower weight is the pros' for the deaths under the own tower that
	// are no gank kills: a gank's victim already weighs in the gank (15-12).
	const RATIO = { gank: pro.mobility.gank, tower: pro.mobility.towerOther };

	it("a laner of mobility 7-10 weighs the pros' ratio of one of 0-6 in ganks and under the tower; 4-6 weighs as 0-3", () => {
		for (const play of ["gank", "tower"] as const)
			for (const role of LANERS) {
				const low = mobilityWeight(play, role, 0);
				expect(mobilityWeight(play, role, 6)).toBe(low);
				expect(mobilityWeight(play, role, 10)).toBe(
					mobilityWeight(play, role, 7),
				);
				const ratio = (mobilityWeight(play, role, 7) * 10_000) / low;
				near(ratio, RATIO[play], 2);
			}
	});

	it("keeps each laner role's total: over the pros' picks the weights average 10,000", () => {
		for (const play of ["gank", "tower"] as const)
			for (const role of LANERS) {
				const [low = 0, high = 0] = pro.mobility.picks[role];
				const mean =
					(low * mobilityWeight(play, role, 0) +
						high * mobilityWeight(play, role, 10)) /
					(low + high);
				near(mean, 10_000, 2);
			}
	});

	it("leaves the jungler at 10,000 in ganks and under the tower", () => {
		expect(mobilityWeight("gank", "jungle", 10)).toBe(10_000);
		expect(mobilityWeight("tower", "jungle", 0)).toBe(10_000);
	});

	it("weighs a play under the tower by the product of its dead laners' weights, so each keeps his ratio whoever falls with him", () => {
		const state = withChampions(base(), "red", {
			mobility: { top: 10, mid: 0 },
		});
		const top = mobilityWeight("tower", "top", 10);
		const mid = mobilityWeight("tower", "mid", 0);
		expect(towerWeight(state, "red", [])).toBe(10_000);
		expect(towerWeight(state, "red", ["top"])).toBe(top);
		expect(towerWeight(state, "red", ["top", "jungle"])).toBe(top);
		near(towerWeight(state, "red", ["top", "mid"]), (top * mid) / 10_000, 1);
	});

	// A dive draws its lane at random and, in bot, the ADC or the support by
	// their pro deaths (`laneVictim`): each laner's chance to be drawn.
	const DRAWN = {
		top: 1 / 3,
		mid: 1 / 3,
		bot: 2271 / (2271 + 2589) / 3,
		support: 2589 / (2271 + 2589) / 3,
	} as const;

	it("in one team, dives drawn on two laners go on in the ratio of their tower weights", () => {
		const state = withChampions(base(), "red", {
			mobility: { ...allOf(0), top: 10, bot: 8 },
		});
		const goes = (role: Role) => diveGoesOn(state, "red", role);
		const weight = (role: Role, mobility: number) =>
			mobilityWeight("tower", role, mobility);
		near(
			(goes("top") * 10_000) / goes("mid"),
			(weight("top", 10) * 10_000) / weight("mid", 0),
			5,
		);
		near(
			(goes("bot") * 10_000) / goes("support"),
			(weight("bot", 8) * 10_000) / weight("support", 0),
			5,
		);
	});

	it("whatever the mobility of a team's laners, the dives that go on against it total the pros' rate (#1548, user 15-12)", () => {
		const mixes = [allOf(0), allOf(10), { ...allOf(0), top: 10, mid: 9 }];
		for (const mobility of mixes) {
			const state = withChampions(base(), "red", { mobility });
			const total = LANERS.reduce(
				(sum, role) => sum + DRAWN[role] * diveGoesOn(state, "red", role),
				0,
			);
			near((total * DIVE_BOOST) / 10_000, 10_000, 5);
		}
	});

	it("a melee support dies the pros' ratio of a ranged one per pick in a whole fight, keeping the support's total; other roles weigh 10,000", () => {
		// The fights draw who dies without repeating, so the weight of one draw
		// is above the ratio per pick; this checks the ratio per pick over the
		// pros' moments of two deaths or more (`trades`, `earlyTrades`). Of a
		// support's deaths in them, 11 % are not of a fight (6 % hunts and chases,
		// 5 % ganks, roams, lanes, invades and dives) and take a melee one 0.98
		// times as often: the draw makes up for them (#1869).
		const ranged = meleeWeight("support", false);
		const melee = meleeWeight("support", true);
		expect(melee * 10_000).toBeGreaterThan(ranged * pro.melee.fight);
		const deaths = (weight: number) => supportDeaths(weight);
		const drawn = (deaths(melee) * 10_000) / deaths(ranged);
		near(0.89 * drawn + 0.11 * 9_800, pro.melee.fight, 20);
		const [rangedPicks = 0, meleePicks = 0] = pro.melee.picks;
		const mean =
			(rangedPicks * deaths(ranged) + meleePicks * deaths(melee)) /
			(rangedPicks + meleePicks);
		near((mean * 10_000) / deaths(10_000), 10_000, 15);
		for (const role of ["top", "jungle", "mid", "bot"] as const) {
			expect(meleeWeight(role, true)).toBe(10_000);
			expect(meleeWeight(role, false)).toBe(10_000);
		}
	});

	it("weighs a side's fight deaths by its support's range", () => {
		const weights = [100, 100, 100, 100, 100];
		const state = withChampions(base(), "red", { melee: { support: true } });
		const red = meleeWeighted(state, "red", ROLES, weights);
		const blue = meleeWeighted(
			withChampions(base(), "blue", { melee: { support: false } }),
			"blue",
			ROLES,
			weights,
		);
		expect(red.slice(0, 4)).toEqual(weights.slice(0, 4).map((w) => w * 10_000));
		expect(red[4]).toBe(100 * meleeWeight("support", true));
		expect(blue[4]).toBe(100 * meleeWeight("support", false));
	});

	it("a gank goes on by its own victim's weight, never above its roll, and over the pros' picks as often as they gank (#1577)", () => {
		for (const role of LANERS) {
			const goes = (mobility: number) =>
				gankGoesOn(
					withChampions(base(), "red", { mobility: { [role]: mobility } }),
					"red",
					role,
				);
			expect(goes(0)).toBeLessThanOrEqual(10_000);
			near((goes(7) * 10_000) / goes(6), pro.mobility.gank, 5);
			const [low = 0, high = 0] = pro.mobility.picks[role];
			const mean = (low * goes(0) + high * goes(10)) / (low + high);
			near((mean * GANK_BOOST) / 10_000, 10_000, 5);
		}
	});

	it("a gank with nobody to kill keeps its rate", () => {
		near(
			(gankGoesOn(base(), "red", undefined) * GANK_BOOST) / 10_000,
			10_000,
			5,
		);
	});
});

describe("#1548 · who dies", () => {
	const slot = (contest: number) => (kill: number) => ({
		contest,
		event: 0,
		kill,
	});

	it("a gank in bot draws the ADC or the support alike whatever their mobility: whether it goes on weighs it (#1577)", () => {
		const draw = (mobility: number) => {
			const state = withChampions(base(), "red", {
				mobility: { bot: mobility },
			});
			return Array.from({ length: 500 }, (_, kill) =>
				gankVictim(state, "bot", slot(CONTEST_IDS.gank)(kill), ROLES),
			);
		};
		expect(draw(9)).toEqual(draw(2));
	});

	it("a melee support dies in more fights than a ranged one, and the rest in fewer", () => {
		const draw = (melee: boolean) => {
			const state = withChampions(base(), "red", { melee: { support: melee } });
			return Array.from(
				{ length: DRAWS },
				(_, kill) =>
					fightVictims(
						state,
						"red",
						slot(CONTEST_IDS.fight)(kill),
						ROLES,
						1,
					)[0],
			);
		};
		const melee = draw(true);
		const ranged = draw(false);
		expect(count(melee, "support")).toBeGreaterThan(count(ranged, "support"));
		expect(count(melee, "jungle")).toBeLessThan(count(ranged, "jungle"));
	});

	it("a support is hunted by his pro deaths alone and whether he is melee, with the weight of a fight's draw (#1869)", () => {
		// The pros' deaths alone from 14:00 (E0, K64) of the other four and his.
		const [others, own] = [1997 + 1491 + 1550 + 872, 1310];
		for (const melee of [true, false]) {
			const state = withChampions(base(), "red", { melee: { support: melee } });
			const victims = Array.from({ length: DRAWS }, (_, kill) =>
				huntVictim(state, "red", slot(CONTEST_IDS.hunt)(kill), ROLES),
			);
			const support = (own * meleeWeight("support", melee)) / 10_000;
			// A point is over three standard errors of these draws.
			near(
				(count(victims, "support") * 100) / DRAWS,
				(100 * support) / (support + others),
				1,
			);
		}
	});

	it("a laner's mobility moves his own gank deaths at the pros' ratio, and nobody else's (#1577)", () => {
		const gank = LANE_CONTESTS.find(({ id }) => id === CONTEST_IDS.gank);
		/** Gank deaths of each laner of red with a top of this mobility. */
		const deaths = (top: number) => {
			const state = withChampions(
				withChampions(base(), "blue", { mobility: allOf(0) }),
				"red",
				{ mobility: { ...allOf(0), top } },
			);
			const names = state.context.red.players;
			const found = { top: 0, mid: 0, bot: 0, support: 0 };
			for (let seed = 0; seed < 40_000; seed++) {
				const now = { ...state, context: { ...state.context, seed } };
				if (!gank?.due(now)) continue;
				for (const { kills } of gank.resolve(now, createRng(seed), 30))
					for (const role of LANERS)
						if (kills[0]?.victim === names[role]) found[role]++;
			}
			return found;
		};
		const { top: mobile, ...others } = deaths(10);
		const { top: immobile, ...same } = deaths(0);
		expect(others).toEqual(same);
		expect(immobile).toBeGreaterThan(400);
		near((mobile * 10_000) / immobile, pro.mobility.gank, 300);
	});

	it("the calendar raises the ganks for those that will not go on (#1577)", () => {
		// Junglers and tempo that add nothing: the rules' chance and the plans.
		const state = base();
		const { rules } = state.context;
		const plays = {
			...rules.plays,
			gank: {
				...rules.plays.gank,
				skirmishing: 0,
				lanePressure: 0,
				tempo: { slow: 0, balanced: 0, fast: 0 },
			},
		};
		const context = { ...state.context, rules: { ...rules, plays } };
		const SEEDS = 5_000;
		let drawn = 0;
		let plain = 0;
		for (let minute = 3; minute <= 14; minute++) {
			const now = { ...state, minute, context };
			plain += plannedChance(now, "gank", plays.gank.chance) / 12;
			for (let seed = 0; seed < SEEDS; seed++)
				if (gankLane({ ...now, context: { ...context, seed } })) drawn++;
		}
		// Not raised, it would be about 80 below; three standard errors are 38.
		near((drawn * 10_000) / (SEEDS * 12), (plain * GANK_BOOST) / 10_000, 38);
	});

	it("the ganks reach every lane alike, whatever its laners' mobility (#1577)", () => {
		const lanes = (mobility: number) =>
			Array.from({ length: 1000 }, (_, seed) =>
				gankLane({
					...withChampions(base(), "red", { mobility: { top: mobility } }),
					minute: 3 + (seed % 12),
					context: {
						...withChampions(base(), "red", { mobility: { top: mobility } })
							.context,
						seed,
					},
				}),
			);
		expect(lanes(10)).toEqual(lanes(0));
	});
});

describe("#1548 · kills under a tower", () => {
	const markedOf = (kind: "gank" | "kill") => (mobility: number) => {
		const play: Contest = {
			id: CONTEST_IDS.gank,
			due: () => true,
			resolve: () => [
				{
					kind,
					side: "blue",
					zone: "lane-top",
					second: 30,
					kills: [{ killer: "b", victim: "r", assists: [] }],
					gold: { blue: 0, red: 0 },
					causes: [],
					chance: 5000,
				},
			],
		};
		let under = 0;
		for (let seed = 0; seed < 4000; seed++) {
			const state = withChampions(base(), "red", {
				mobility: { top: mobility },
			});
			const victim = state.context.red.players.top;
			const contest: Contest = {
				...play,
				resolve: (s, rng, second) =>
					play.resolve(s, rng, second).map((e) => ({
						...e,
						kills: e.kills.map((k) => ({ ...k, victim })),
					})),
			};
			const [e] = markUnderTower(contest).resolve(
				{ ...state, context: { ...state.context, seed } },
				createRng(seed),
				30,
			);
			if (e?.tier !== undefined) under++;
		}
		return under;
	};

	it("a mobile laner's hunt kill is marked under his tower less often than an immobile one's, at the pros' ratio for the deaths that are no gank kills", () => {
		const marked = markedOf("kill");
		const mobile = marked(9);
		const immobile = marked(2);
		expect(mobile).toBeLessThan(immobile);
		near((mobile * 10_000) / immobile, pro.mobility.towerOther, 1_000);
	});

	it("a gank kill is marked at the same share whatever the victim's mobility: it already weighs in the gank (user, 15-12)", () => {
		const marked = markedOf("gank");
		expect(marked(9)).toBe(marked(2));
	});
});

describe("#1548 · the breakdown says it", () => {
	const games = lazy(() =>
		Array.from({ length: 60 }, (_, seed) => {
			const setup = matchSetup({ seed });
			// Without the gank trades, fights of the pros' tables (#1535).
			const played = playMatch(setup, matchContests(NO_TRADES));
			return { ...played, state: createMatch(setup) };
		}),
	);
	/** The side, role and champion of each player of a game. */
	const playersOf = (state: MatchState) =>
		new Map(
			(["blue", "red"] as const).flatMap((side) =>
				ROLES.map(
					(role) =>
						[
							state.context[side].players[role],
							{
								role,
								mobility: state.context[side].mobility[role],
								melee: state.context[side].melee[role],
							},
						] as const,
				),
			),
		);

	it("a gank or a dive kill of a laner of mobility 0-6 marks his low mobility, and no other", () => {
		let marked = 0;
		for (const { state, events } of games()) {
			const players = playersOf(state);
			for (const e of events) {
				if (e.kind !== "gank" && e.kind !== "dive") continue;
				// A dive the defender denies kills the diver, not the dived.
				const first =
					e.side === (e.initiator ?? e.side) ? e.kills[0] : undefined;
				const victim = first ? players.get(first.victim) : undefined;
				const low =
					victim !== undefined &&
					victim.role !== "jungle" &&
					victim.mobility < pro.mobility.from;
				const mark = e.causes.find((c) => c.key === "mobility");
				expect(mark !== undefined, `${e.kind} ${e.minute}`).toBe(low);
				if (mark) {
					expect(mark.points).toBe(0);
					marked++;
				}
			}
		}
		expect(marked).toBeGreaterThan(20);
	});

	it("a fight or a hunt where a melee support of the side that lost it died marks it", () => {
		let marked = 0;
		for (const { state, events } of games()) {
			const players = playersOf(state);
			const sideOf = (player: string) =>
				Object.values(state.context.blue.players).includes(player)
					? "blue"
					: "red";
			for (const e of events) {
				if (e.kind !== "fight" && e.kind !== "kill") continue;
				const fell = e.kills.some((k) => {
					const victim = players.get(k.victim);
					return (
						sideOf(k.victim) !== e.side &&
						victim?.role === "support" &&
						victim.melee
					);
				});
				const mark = e.causes.find((c) => c.key === "melee");
				expect(mark !== undefined).toBe(fell);
				if (mark) marked++;
			}
		}
		expect(marked).toBeGreaterThan(5);
	});
});
