import {
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { int } from "../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { scenario } from "./calibration/scenarios";
import { INVADE_CONTEST, invadeOdds } from "./contests/invade";
import { laneContests } from "./contests/lane";
import { gameSample } from "./fixtures/sample";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, matchContests, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import { type Calendar, VARIABLE } from "./schedule";
import { createMatch, type MatchState, other } from "./state";

// Plan 45, E5 (#1399): invades (`invade`, stream 44), the lone kills in the
// victim's own jungle from 2:00 to 14:00 and the level-1 plays of minutes 1
// and 2; and, approved by the user on 13-12, early fights placed with the
// pros' jungle share and lane duels that no longer kill before 2:00.

const sample = gameSample(120, (seed) =>
	playMatch(matchSetup({ seed }), MATCH_CONTESTS),
);
const games = sample.all;
/** The same games without the ganks' trades (#1535). */
const untraded = gameSample(120, (seed) =>
	playMatch(
		matchSetup({ seed }),
		matchContests({ ...VARIABLE, gankTrades: false }),
	),
);
const events = (kind: MatchEvent["kind"]) =>
	games().flatMap((game) => game.events.filter((e) => e.kind === kind));
const at = (e: MatchEvent) => gameSecond(e.minute, e.second);
const inJungle = (e: MatchEvent) => e.zone.startsWith("jungle-");

it.each([
	...sample.blocks.map((block, i) => ["", i, block] as const),
	...untraded.blocks.map(
		(block, i) => [" without the ganks' trades", i, block] as const,
	),
])("plays the sample games%s, block %i", (_, __, block) => {
	expect(block()).toHaveLength(20);
});

it("the samples have 120 games each", () => {
	expect(games()).toHaveLength(120);
	expect(untraded.all()).toHaveLength(120);
});

describe("level 1 is the invades' (D2, user 13-12)", () => {
	it("a lane duel before 2:00 never kills", () => {
		const early = events("lane").filter((e) => at(e) < 2 * 60);
		expect(early.length).toBeGreaterThan(100);
		for (const e of early) expect(e.kills).toEqual([]);
	});

	it("a lane duel from 2:00 still can", () => {
		expect(
			events("lane").some((e) => at(e) >= 2 * 60 && e.kills.length > 0),
		).toBe(true);
	});
});

describe("early fights take the pros' jungle share (D1, user 13-12)", () => {
	it("before 14:00, about 30 % of the fights are in a jungle quadrant and the rest at the pits", () => {
		// Without the ganks' trades, placed where the pros' gank moments fall
		// (#1535): the fights of the fight contest.
		const early = untraded
			.all()
			.flatMap((game) => game.events)
			.filter((e) => e.kind === "fight" && at(e) < 14 * 60);
		expect(early.length).toBeGreaterThan(80);
		const share = (early.filter(inJungle).length * 100) / early.length;
		expect(share).toBeGreaterThan(18);
		expect(share).toBeLessThan(42);
		for (const e of early.filter((e) => !inJungle(e)))
			expect(["dragon-pit", "baron-pit"]).toContain(e.zone);
	});

	it("from 14:00, about 22 % of the fights are in a jungle quadrant and the rest at the pits or at the base under siege (#1898, #1951)", () => {
		const late = events("fight").filter((e) => at(e) >= 14 * 60);
		// The pros' 22.3 % within three standard errors of some 600 fights.
		expect(late.length).toBeGreaterThan(500);
		const share = (late.filter(inJungle).length * 100) / late.length;
		expect(share).toBeGreaterThan(17);
		expect(share).toBeLessThan(28);
		for (const e of late.filter((e) => !inJungle(e)))
			expect(["dragon-pit", "baron-pit", "base-blue", "base-red"]).toContain(
				e.zone,
			);
	});
});

/** The side of each player of a game's state. */
const sidesOf = (state: MatchState) =>
	new Map(
		(["blue", "red"] as const).flatMap((side) =>
			Object.values(state.context[side].players).map(
				(player) => [player, side] as const,
			),
		),
	);

describe("V15 · invades", () => {
	const invades = lazy(() =>
		games().flatMap(({ events, state }) =>
			events
				.filter((e) => e.kind === "invade")
				.map((e) => ({ e, sides: sidesOf(state) })),
		),
	);

	it("are a lone kill of the invaded side in its own jungle before 14:00, with a cause", () => {
		expect(invades().length).toBeGreaterThan(15);
		for (const { e, sides } of invades()) {
			expect(at(e)).toBeLessThan(14 * 60);
			expect(e.kills).toHaveLength(1);
			const victim = sides.get(e.kills[0]?.victim ?? "");
			expect(victim).toBe(other(e.side));
			expect(e.zone.startsWith(`jungle-${victim}-`)).toBe(true);
			expect(e.causes.some((c) => c.points !== 0)).toBe(true);
		}
	});

	it("vary in number between games", () => {
		const counts = new Set(
			games().map(
				({ events }) => events.filter((e) => e.kind === "invade").length,
			),
		);
		expect(counts.size).toBeGreaterThanOrEqual(3);
	});

	it("can draw first blood (V6)", () => {
		expect(invades().some(({ e }) => e.kills.some((k) => k.firstBlood))).toBe(
			true,
		);
	});
});

/** Minute `minute` of seed 5, with `change` on top. */
const early = (
	minute: number,
	change: Partial<MatchState> = {},
): MatchState => ({
	...createMatch(matchSetup({ seed: 5 })),
	minute,
	...change,
});
const resolveAll = (state: MatchState, seeds: number) =>
	Array.from({ length: seeds }, (_, seed) =>
		INVADE_CONTEST.resolve(
			// The victim is drawn from the match's own seed.
			{ ...state, context: { ...state.context, seed } },
			createRng(
				deriveSeed(seed, SCOPES.match, 1, state.minute, INVADE_CONTEST.id),
			),
			30,
		),
	).flat();
/** Invades per 10,000 contests of `state`. */
const rate = (state: MatchState, seeds = 20_000) =>
	(resolveAll(state, seeds).length * 10_000) / seeds;

/** `side` with the player of `role` down through the minute. */
const down = (state: MatchState, side: Side, role: Role): MatchState => ({
	...state,
	[side]: {
		...state[side],
		players: {
			...state[side].players,
			[role]: { ...state[side].players[role], respawnAt: 5000, diedAt: 0 },
		},
	},
});
/** `side` with its jungler down through the minute. */
const junglerDown = (state: MatchState, side: Side) =>
	down(state, side, "jungle");

describe("V15 · when an invade can happen", () => {
	it("at level 1, in minute 1 and in minute 2, in about 4.5 % of the games between them", () => {
		const both = rate(early(1)) + rate(early(2));
		expect(both).toBeGreaterThan(300);
		expect(both).toBeLessThan(600);
	});

	it("from 2:00 to 14:00, about the pros' 0.28 lone kills in the enemy jungle a game", () => {
		let total = 0;
		for (let minute = 3; minute <= 14; minute++)
			total += rate(early(minute), 4000);
		expect(total).toBeGreaterThan(1800);
		expect(total).toBeLessThan(4200);
	});

	it("never from 14:00", () => {
		expect(INVADE_CONTEST.due(early(14))).toBe(true);
		expect(INVADE_CONTEST.due(early(15))).toBe(false);
	});

	it("a side with its jungler down never invades; with both down there is none", () => {
		const found = resolveAll(junglerDown(early(8), "blue"), 20_000);
		expect(found.length).toBeGreaterThan(0);
		for (const e of found) expect(e.side).toBe("red");
		expect(
			resolveAll(junglerDown(junglerDown(early(8), "blue"), "red"), 20_000),
		).toEqual([]);
	});
});

describe("V15 · only players up take part (review of #1520)", () => {
	it("a player down is never the killer, an assistant or the victim of an invade", () => {
		const hurt = [
			["blue", "mid"],
			["blue", "support"],
			["red", "top"],
			["red", "bot"],
		] as const;
		for (const minute of [1, 8]) {
			const state = hurt.reduce(
				(s, [side, role]) => down(s, side, role),
				early(minute),
			);
			const gone = new Set(
				hurt.map(([side, role]) => state.context[side].players[role]),
			);
			const kills = resolveAll(state, 20_000).flatMap((e) => e.kills);
			expect(kills.length).toBeGreaterThan(0);
			for (const k of kills)
				for (const player of [k.killer, k.victim, ...k.assists])
					expect(gone.has(player)).toBe(false);
		}
	});
});

describe("D2 · the lane duel of minute 2 still rolls its kill", () => {
	it("with a kill or without, the duel and the draws after it are the same", () => {
		const state = early(2);
		const play = (calendar: Calendar) => {
			const [, mid] = laneContests(calendar);
			return Array.from({ length: 2000 }, (_, seed) => {
				const rng = createRng(
					deriveSeed(seed, SCOPES.match, 1, 2, mid?.id ?? 0),
				);
				const [event] = mid?.resolve(state, rng, 30) ?? [];
				return {
					side: event?.side,
					plates: event?.plates,
					kills: event?.kills.length ?? 0,
					next: int(rng, 0, 1_000_000),
				};
			});
		};
		const killing = play({ ...VARIABLE, soloKill: () => 1570 });
		const quiet = play(VARIABLE);
		expect(killing.some((d) => d.kills > 0)).toBe(true);
		expect(quiet.every((d) => d.kills === 0)).toBe(true);
		expect(quiet.map(({ kills, ...rest }) => rest)).toEqual(
			killing.map(({ kills, ...rest }) => rest),
		);
	});
});

describe("V15 · who dies", () => {
	const victims = (state: MatchState) => {
		const sides = sidesOf(state);
		const roleOf = new Map(
			(["blue", "red"] as const).flatMap((side) =>
				ROLES.map((role) => [state.context[side].players[role], role] as const),
			),
		);
		return resolveAll(state, 40_000).flatMap((e) =>
			e.kills.flatMap((k) =>
				sides.get(k.victim) ? [roleOf.get(k.victim)] : [],
			),
		);
	};
	const count = (list: readonly unknown[], role: string) =>
		list.filter((r) => r === role).length;

	it("at level 1 the support dies most and the top least, as in the pros", () => {
		const list = victims(early(1));
		expect(count(list, "support")).toBeGreaterThan(count(list, "top"));
	});

	it("later the jungler dies most and the ADC little, as in the pros' lone kills in a jungle", () => {
		const list = victims(early(8));
		expect(count(list, "jungle")).toBeGreaterThan(count(list, "top"));
		expect(count(list, "jungle")).toBeGreaterThan(count(list, "bot"));
	});
});

describe("V19 · what drives an invade", () => {
	const withSkirmishing = (state: MatchState, value: number): MatchState => ({
		...state,
		context: {
			...state.context,
			blue: {
				...state.context.blue,
				skirmishing: { ...state.context.blue.skirmishing, jungle: value },
			},
			red: {
				...state.context.red,
				skirmishing: { ...state.context.red.skirmishing, jungle: value },
			},
		},
	});

	it("junglers' skirmishing raises how often", () => {
		expect(rate(withSkirmishing(early(8), 90))).toBeGreaterThan(
			rate(withSkirmishing(early(8), 40)),
		);
	});

	it("the invaded side's vision counts against the invader", () => {
		const { causes } = invadeOdds(early(8), gameSecond(8, 30));
		expect(causes.some((c) => c.key === "vision")).toBe(true);
	});

	it("the jungler and skirmishing are in the why, over ten real matchups", () => {
		const keys = new Set(
			Array.from({ length: 10 }, (_, seed) => {
				const state = { ...createMatch(scenario(0, seed, "real")), minute: 8 };
				return invadeOdds(state, gameSecond(8, 30)).causes.map((c) => c.key);
			}).flat(),
		);
		for (const key of ["jungler", "skirmishing"]) expect(keys).toContain(key);
	});

	/** Minute 8 of seed 5 with blue on `tempo` and red balanced. */
	const withTempo = (tempo: "fast" | "balanced"): MatchState => {
		const setup = matchSetup({ seed: 5 });
		const teams = setup.match.teams.map((team) => ({
			...team,
			strategy: {
				...team.strategy,
				tempo: team.id === setup.blue.team ? tempo : ("balanced" as const),
			},
		}));
		return {
			...createMatch({ ...setup, match: { ...setup.match, teams } }),
			minute: 8,
		};
	};

	it("a fast plan invades more often than a balanced one, and its early tempo is in the why", () => {
		expect(rate(withTempo("fast"))).toBeGreaterThan(
			rate(withTempo("balanced")),
		);
		const tempo = invadeOdds(withTempo("fast"), gameSecond(8, 30)).causes.find(
			(c) => c.key === "tempo",
		);
		expect(tempo?.points).toBeGreaterThan(0);
	});
});

describe("invades are their own contest", () => {
	it("draws from stream 44", () => {
		expect(INVADE_CONTEST.id).toBe(CONTEST_IDS.invade);
		expect(CONTEST_IDS.invade).toBe(44);
		expect(MATCH_CONTESTS.map((c) => c.id)).toContain(44);
	});
});
