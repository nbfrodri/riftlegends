import type { MatchEvent, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { DIVE_CONTEST, diveOdds } from "./contests/dive";
import { HUNT_CONTEST, huntContest } from "./contests/hunt";
import { markUnderTower } from "./contests/under-tower";
import { sampleGames } from "./fixtures/sample-games";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, matchContests, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import { TODAY, VARIABLE } from "./schedule";
import {
	applyEvents,
	createMatch,
	LANES,
	type Lane,
	type MatchState,
	other,
} from "./state";

// Plan 45, E4 (#1398): dives (`dive`, stream 42) under a standing outer or
// inner tower, without the jungler and outside a fight; and the other kills
// marked under a tower at the pros' shares, from a stream of their own, so
// K68 counts them as the pros do (user, 11-12).

const sample = sampleGames(120, 4);
const { games } = sample;
const laneOf = (zone: string) => zone.slice("lane-".length) as Lane;

/** The side of each player. */
const sidesOf = (state: MatchState) =>
	new Map(
		(["blue", "red"] as const).flatMap((side) =>
			Object.values(state.context[side].players).map(
				(player) => [player, side] as const,
			),
		),
	);

const dives = lazy(() =>
	games().flatMap(({ events, state }) => {
		const sides = sidesOf(state);
		return events
			.filter((e) => e.kind === "dive")
			.map((e) => ({ e, sides, state }));
	}),
);

it.each(sample.parts)(
	"plays the sample games from seed $from up to but excluding $to",
	({ from, to, games }) => {
		expect(games()).toHaveLength(to - from);
	},
);

it("plays the sample games", () => {
	expect(games()).toHaveLength(120);
});

describe("V14 · dives", () => {
	it("come from 2:00 in a lane, under a tower, with who started it, a kill and a cause", () => {
		expect(dives().length).toBeGreaterThan(30);
		for (const { e } of dives()) {
			expect(gameSecond(e.minute, e.second)).toBeGreaterThanOrEqual(2 * 60);
			expect(LANES).toContain(laneOf(e.zone));
			expect([1, 2]).toContain(e.tier);
			expect(e.initiator).toBeDefined();
			expect(e.kills.length).toBeGreaterThanOrEqual(1);
			expect(e.causes.some((c) => c.points !== 0)).toBe(true);
		}
	});

	it("are mostly won by the attacker, who kills a defender; the defender can win and kill a diver", () => {
		const all = dives();
		const won = all.filter(({ e }) => e.side === e.initiator);
		const lost = all.filter(({ e }) => e.side !== e.initiator);
		expect(won.length).toBeGreaterThan(lost.length);
		expect(lost.length).toBeGreaterThan(0);
		for (const { e, sides } of won)
			expect(e.kills.some((k) => sides.get(k.victim) === other(e.side))).toBe(
				true,
			);
		for (const { e, sides } of lost)
			expect(e.kills.every((k) => sides.get(k.victim) === e.initiator)).toBe(
				true,
			);
	});

	it("a traded dive: the diver kills his victim, then a defender still up takes him; nobody kills after falling (#528)", () => {
		// Minute 20, every tower up: 20,000 draws of seed 7's game.
		const state = { ...createMatch(matchSetup({ seed: 7 })), minute: 20 };
		let traded = 0;
		for (let seed = 0; seed < 20_000; seed++) {
			const [e] = DIVE_CONTEST.resolve(
				{ ...state, context: { ...state.context, seed } },
				createRng(deriveSeed(seed, SCOPES.match, 1, 20, CONTEST_IDS.dive)),
				20,
			);
			if (!e || e.side !== e.initiator || e.kills.length < 2) continue;
			traded++;
			const [won, lost] = e.kills;
			expect(won?.fightSecond ?? 0).toBeLessThan(lost?.fightSecond ?? 0);
			expect(lost?.victim).toBe(won?.killer);
			expect([lost?.killer, ...(lost?.assists ?? [])]).not.toContain(
				won?.victim,
			);
			// Each kill pays its killer and its assistants' bag (review of #1557).
			const { kill, assist } = state.context.rules.economy;
			expect(e.gold[other(e.side)]).toBe(kill + assist);
		}
		expect(traded).toBeGreaterThan(10);
	});

	it("never have the attacker's jungler as killer or victim", () => {
		for (const { e, state } of dives()) {
			const jungler = state.context[e.initiator as Side].players.jungle;
			for (const k of e.kills) {
				expect(k.killer).not.toBe(jungler);
				expect(k.victim).not.toBe(jungler);
			}
		}
	});

	it("vary in number between games", () => {
		const counts = new Set(
			games().map(
				({ events }) => events.filter((e) => e.kind === "dive").length,
			),
		);
		expect(counts.size).toBeGreaterThanOrEqual(3);
	});
});

/** Minute 8 of seed 5, with `change` on top. */
const early = (change: Partial<MatchState> = {}): MatchState => ({
	...createMatch(matchSetup({ seed: 5 })),
	minute: 8,
	...change,
});
const resolveAll = (state: MatchState, seeds = 2000) =>
	Array.from({ length: seeds }, (_, seed) =>
		DIVE_CONTEST.resolve(
			state,
			createRng(
				deriveSeed(seed, SCOPES.match, 1, state.minute, DIVE_CONTEST.id),
			),
			30,
		),
	).flat();

describe("the attacker's jungler in a dive (E4, user 12-12)", () => {
	/** The won dives of `seeds` seeds at `minute`, with the attacker's jungler. */
	const wonAt = (minute: number, seeds: number) => {
		const state = early({ minute });
		return resolveAll(state, seeds)
			.filter((e) => e.side === e.initiator)
			.map((e) => ({
				e,
				jungler: state.context[e.initiator as Side].players.jungle,
			}));
	};

	it("assists in about two thirds of the won dives from 14:00, as the pros' dive kills outside a fight", () => {
		const won = wonAt(20, 20_000);
		const helped = won.filter(({ e, jungler }) =>
			e.kills.some((k) => k.assists.includes(jungler)),
		).length;
		expect(won.length).toBeGreaterThan(100);
		const share = (helped * 10_000) / won.length;
		expect(share).toBeGreaterThan(5_800);
		expect(share).toBeLessThan(7_600);
	});

	it("assists in about one in eight won dives before 14:00, as the pros' dive kills off a gank", () => {
		const won = wonAt(8, 20_000);
		const helped = won.filter(({ e, jungler }) =>
			e.kills.some((k) => k.assists.includes(jungler)),
		).length;
		expect(won.length).toBeGreaterThan(400);
		const share = (helped * 10_000) / won.length;
		expect(share).toBeGreaterThan(700);
		expect(share).toBeLessThan(1_800);
	});

	it("never helps in a dive the defender wins", () => {
		const state = early({ minute: 20 });
		for (const e of resolveAll(state, 4000).filter(
			(e) => e.side !== e.initiator,
		)) {
			const jungler = state.context[e.initiator as Side].players.jungle;
			for (const k of e.kills) expect(k.assists).not.toContain(jungler);
		}
	});
});

describe("V14 · nothing to dive", () => {
	/** `side` of `early()`, having lost `towers` in each lane, one a minute from 1:00. */
	const lost = (side: Side, towers: Record<Lane, number>) => ({
		...early()[side],
		towers,
		towerSeconds: {
			top: Array.from({ length: towers.top }, (_, i) => (i + 1) * 60),
			mid: Array.from({ length: towers.mid }, (_, i) => (i + 1) * 60),
			bot: Array.from({ length: towers.bot }, (_, i) => (i + 1) * 60),
		},
	});

	it("with no outer or inner tower up there is no dive", () => {
		const bare = (side: Side) => lost(side, { top: 2, mid: 3, bot: 2 });
		expect(resolveAll(early({ blue: bare("blue"), red: bare("red") }))).toEqual(
			[],
		);
	});

	it("dives only the lanes where the defender's outer or inner tower stands", () => {
		const bare = (side: Side) => lost(side, { top: 2, mid: 1, bot: 2 });
		const found = resolveAll(early({ blue: bare("blue"), red: bare("red") }));
		expect(found.length).toBeGreaterThan(0);
		for (const e of found) {
			expect(e.zone).toBe("lane-mid");
			expect(e.tier).toBe(2);
		}
	});

	it("before 2:00 there is no dive", () => {
		expect(DIVE_CONTEST.due(early({ minute: 2 }))).toBe(false);
		expect(DIVE_CONTEST.due(early({ minute: 3 }))).toBe(true);
	});
});

describe("V18 · what decides a dive", () => {
	const AT = gameSecond(8, 30);

	it("the tower stands for the defender", () => {
		const { causes } = diveOdds(early(), "blue", "top", AT);
		const turret = causes.find((c) => c.key === "turret");
		expect(turret?.points).toBeLessThan(0);
	});

	it("the diver brings a player of more as its own cause, not `numbers`, which is for players down (#529)", () => {
		const { causes } = diveOdds(early(), "blue", "top", AT);
		expect(causes.find((c) => c.key === "diver")?.points).toBeGreaterThan(0);
		expect(causes.find((c) => c.key === "numbers")).toBeUndefined();
	});

	it("levels of more raise the attacker's odds", () => {
		const state = early();
		const ahead: MatchState = {
			...state,
			blue: { ...state.blue, xp: state.blue.xp.map(() => 20_000) },
		};
		expect(diveOdds(ahead, "blue", "top", AT).chance).toBeGreaterThan(
			diveOdds(state, "blue", "top", AT).chance,
		);
	});
});

describe("dives are their own contest", () => {
	it("draws from stream 42", () => {
		expect(DIVE_CONTEST.id).toBe(CONTEST_IDS.dive);
		expect(CONTEST_IDS.dive).toBe(42);
		expect(MATCH_CONTESTS.map((c) => c.id)).toContain(42);
	});
});

/** `events` without the under-tower mark of the kinds that have none of their own. */
const unmarked = (events: readonly MatchEvent[]) =>
	events.map((e) => {
		if (e.kind === "tower" || e.kind === "siege" || e.kind === "dive") return e;
		const { tier: _, ...rest } = e;
		return rest;
	});

describe("the kills under a tower (K68)", () => {
	const plain = matchContests({ ...VARIABLE, dives: false });

	it.each(Array.from({ length: 10 }, (_, seed) => seed))(
		"V2 · the mark only adds a tier: without it the game is the same (seed %i)",
		(seed) => {
			const setup = matchSetup({ seed });
			const marked = playMatch(setup, plain.map(markUnderTower)).events;
			expect(unmarked(marked)).toEqual(playMatch(setup, plain).events);
			expect(marked.some((e) => e.kind !== "tower" && e.tier)).toBe(true);
		},
	);

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	it("goes on ganks, lanes, hunts and fights under the loser's outer or inner tower of their lane", () => {
		let marked = 0;
		for (const { events } of games()) {
			// The highest tier each side lost in each lane so far.
			const lost = {
				blue: { top: 0, mid: 0, bot: 0 },
				red: { top: 0, mid: 0, bot: 0 },
			};
			for (const e of events) {
				if (e.kind === "tower") {
					if (e.tier !== undefined && e.tier <= 3)
						lost[other(e.side)][laneOf(e.zone)] = e.tier;
					continue;
				}
				if (e.tier === undefined || e.kind === "siege" || e.kind === "dive")
					continue;
				marked++;
				expect(["gank", "lane", "kill", "fight"]).toContain(e.kind);
				expect(e.kills.length).toBeGreaterThan(0);
				const towers = lost[other(e.side)];
				const lanes = e.zone.startsWith("lane-") ? [laneOf(e.zone)] : LANES;
				const tier = lanes.reduce(
					(least, lane) =>
						towers[lane] + 1 < least ? towers[lane] + 1 : least,
					4,
				);
				expect(e.tier).toBe(tier);
				expect(tier).toBeLessThanOrEqual(2);
			}
		}
		expect(marked).toBeGreaterThan(100);
	});
});

describe("a kill under a tower counts the towers down at its second (#1548)", () => {
	// Seed 28: a hunt at 23:42 resolves after the structures of minute 23,
	// where the bot outer tower falls at 23:43. The hunt must still see it
	// standing, so its mark is the outer tier, not the inner one.
	const tower = (
		zone: MatchEvent["zone"],
		tier: number,
		minute: number,
		second: number,
	) =>
		({
			kind: "tower",
			side: "blue",
			zone,
			tier,
			minute,
			second,
			game: 1,
			kills: [],
			gold: { blue: 0, red: 0 },
			causes: [],
			chance: 5000,
		}) as MatchEvent;

	it("a tower of the same minute that falls after the kill does not move its tier", () => {
		const base = createMatch(matchSetup({ seed: 28 }));
		const state: MatchState = {
			...applyEvents(base, [
				tower("lane-top", 1, 15, 0),
				tower("lane-top", 2, 22, 43),
				tower("lane-mid", 1, 22, 43),
				tower("lane-top", 3, 23, 18),
				tower("lane-bot", 1, 23, 43),
			]),
			minute: 23,
		};
		const victim = state.context.red.players.mid;
		const hunt = {
			id: CONTEST_IDS.hunt,
			due: () => true,
			resolve: () => [
				{
					kind: "kill" as const,
					side: "blue" as const,
					zone: "jungle-red-top" as const,
					second: 42,
					kills: [{ killer: "b", victim, assists: [] }],
					gold: { blue: 0, red: 0 },
					causes: [],
					chance: 5000,
				},
			],
		};
		const tiers = new Set<number | undefined>();
		for (let seed = 0; seed < 400; seed++) {
			const [e] = markUnderTower(hunt).resolve(
				{ ...state, context: { ...state.context, seed } },
				createRng(seed),
				42,
			);
			tiers.add(e?.tier);
		}
		expect([...tiers].sort()).toEqual([1, undefined]);
	});
});

describe("a dive counts the towers down at its second (#1570)", () => {
	// Dives resolve after the structures of their minute (in seed 1,723 of the
	// sample setup, a dive at 34:44 went under the inner bot tower because
	// the outer one, felled by a push resolved at 34:00, falls at 34:54).
	// At 23:42, red's only lane with a tower to dive is the bot: blue has lost
	// its outer and inner towers everywhere, and red its top and mid ones
	// before minute 23.
	const tower = (
		side: Side,
		lane: Lane,
		tier: number,
		minute: number,
		second: number,
	) =>
		({
			kind: "tower",
			side,
			zone: `lane-${lane}`,
			tier,
			minute,
			second,
			game: 1,
			kills: [],
			gold: { blue: 0, red: 0 },
			causes: [],
			chance: 5000,
		}) as MatchEvent;
	const bare = (side: Side, lanes: readonly Lane[]) =>
		lanes.flatMap((lane, i) => [
			tower(side, lane, 1, 10 + i, 0),
			tower(side, lane, 2, 16 + i, 0),
		]);
	/** Minute 23, with red's bot towers falling as `bot` says. */
	const at23 = (bot: readonly MatchEvent[]): MatchState => ({
		...applyEvents(createMatch(matchSetup({ seed: 28 })), [
			...bare("red", LANES),
			...bare("blue", ["top", "mid"]),
			...bot,
		]),
		minute: 23,
	});
	const divesAt42 = (state: MatchState) =>
		Array.from({ length: 4000 }, (_, seed) =>
			DIVE_CONTEST.resolve(
				state,
				createRng(deriveSeed(seed, SCOPES.match, 1, 23, DIVE_CONTEST.id)),
				42,
			),
		).flat();

	it("an outer tower that falls later in the minute still stands: the dive is under it", () => {
		const found = divesAt42(at23([tower("blue", "bot", 1, 23, 43)]));
		expect(found.length).toBeGreaterThan(0);
		for (const e of found) {
			expect(e.zone).toBe("lane-bot");
			expect(e.tier).toBe(1);
		}
	});

	it("an inner tower that falls later in the minute still opens its lane", () => {
		const found = divesAt42(
			at23([tower("blue", "bot", 1, 18, 0), tower("blue", "bot", 2, 23, 43)]),
		);
		expect(found.length).toBeGreaterThan(0);
		for (const e of found) {
			expect(e.zone).toBe("lane-bot");
			expect(e.tier).toBe(2);
		}
	});
});

describe("late dives take laner hunts (E4, user 12-12)", () => {
	// Minute 20 of 2,000 setups: who scores a hunt comes from the state.
	const batches = Array.from({ length: 8 }, (_, batch) => ({
		from: batch * 250,
		states: lazy(() =>
			Array.from(
				{ length: 250 },
				(_, offset): MatchState => ({
					...createMatch(matchSetup({ seed: batch * 250 + offset })),
					minute: 20,
				}),
			),
		),
	}));
	const huntsOf = (contest: typeof HUNT_CONTEST, states: MatchState[]) =>
		states.map((state) =>
			contest.resolve(state, createRng(state.context.seed), 30),
		);

	it.each(batches)(
		"the calendar of today drops no hunt starting at seed $from",
		({ states }) => {
			expect(TODAY.diveHunts).toBe(0);
			expect(huntsOf(huntContest(TODAY), states())).toEqual(
				huntsOf(HUNT_CONTEST, states()),
			);
		},
	);

	it("drops a share of the hunts a laner wins, never a jungler's, and moves no other draw", () => {
		expect(VARIABLE.diveHunts).toBeGreaterThan(0);
		const states = batches.flatMap((batch) => batch.states());
		const plain = huntsOf(HUNT_CONTEST, states);
		const fewer = huntsOf(huntContest(VARIABLE), states);
		let laners = 0;
		let junglers = 0;
		let dropped = 0;
		plain.forEach((events, seed) => {
			const hunt = events[0];
			if (!hunt) {
				expect(fewer[seed]).toEqual([]);
				return;
			}
			const isJungler =
				hunt.kills[0]?.killer ===
				states[seed]?.context[hunt.side].players.jungle;
			if (isJungler) junglers++;
			else laners++;
			if (fewer[seed]?.length === 0) {
				expect(isJungler).toBe(false);
				dropped++;
			} else expect(fewer[seed]).toEqual(events);
		});
		expect(junglers).toBeGreaterThan(0);
		const share = (dropped * 10_000) / laners;
		expect(share).toBeGreaterThan(VARIABLE.diveHunts / 2);
		expect(share).toBeLessThan(VARIABLE.diveHunts * 2);
	});
});
