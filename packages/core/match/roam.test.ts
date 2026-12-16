import {
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { loadRealContent } from "../content/real";
import plays from "../content/real/pro-plays.json";
import { idiv, max } from "../math/int";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { scenario } from "./calibration/scenarios";
import { CHAMPION_KINDS, type ChampionKind } from "./champion-kind";
import type { ContestEvent } from "./contests/contest";
import { laneContests } from "./contests/lane";
import { roamChance, roamOdds, withRoams } from "./contests/roam";
import { deadNow, ROAM_AWAY } from "./dead-passive";
import { sampleGames } from "./fixtures/sample-games";
import { matchSetup } from "./fixtures/setup";
import { matchContests, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import { ROAMERS } from "./roamers";
import { VARIABLE } from "./schedule";
import { createMatch, type Lane, type MatchState, other } from "./state";

// Plan 45, E6 (#1400): roams (`roam`, stream 48). Approved by the user on
// 13-12 (D3): the mid (to top or bot) or the support (to top or mid) comes to
// a kill of his side in another lane before 14:00 and finishes a second enemy
// within 15 s, at the pros' rate of roam plays without the jungler. With no
// enemy left there, no roam. His own lane farms less that minute.

// Parse the shared data once at file load so the first real matchup only
// pays for building its state (#1555).
loadRealContent();

// Even 16 games in one test exceeded 5 s under load (#1555).
const sample = sampleGames(160, 8);
const { games } = sample;
const at = (e: Pick<MatchEvent, "minute" | "second">) =>
	gameSecond(e.minute, e.second);
const laneOf = (zone: string) => zone.slice("lane-".length) as Lane;

/** The side and role of each player of a game. */
const rolesOf = (state: MatchState) =>
	new Map(
		(["blue", "red"] as const).flatMap((side) =>
			ROLES.map(
				(role) => [state.context[side].players[role], { side, role }] as const,
			),
		),
	);

const roams = lazy(() =>
	games().flatMap(({ events, state }) => {
		const roles = rolesOf(state);
		return events.flatMap((e, i) =>
			e.kind === "roam" ? [{ e, roles, before: events.slice(0, i) }] : [],
		);
	}),
);

it.each(sample.parts)(
	"plays the sample games from seed $from to $to",
	({ from, to, games }) => {
		expect(games()).toHaveLength(to - from);
	},
);

it("plays the sample games", () => {
	expect(games()).toHaveLength(160);
});

describe("V16 · roams", () => {
	it("come before 14:00, into another lane than the roamer's, with one kill of the other side and a cause", () => {
		expect(roams().length).toBeGreaterThan(20);
		for (const { e, roles } of roams()) {
			expect(at(e)).toBeLessThan(14 * 60);
			expect(e.roamer).toBeDefined();
			const roamer = e.roamer as Role;
			expect(ROAMERS[laneOf(e.zone)]).toContain(roamer);
			expect(e.kills).toHaveLength(1);
			const [k] = e.kills;
			expect(roles.get(k?.victim ?? "")?.side).toBe(other(e.side));
			expect(e.causes.some((c) => c.points !== 0)).toBe(true);
		}
	});

	it("the roamer takes part in its kill", () => {
		for (const { e, roles } of roams()) {
			const [k] = e.kills;
			const taking = [k?.killer, ...(k?.assists ?? [])].map((id) =>
				roles.get(id ?? ""),
			);
			expect(taking).toContainEqual({ side: e.side, role: e.roamer });
		}
	});

	it("finish a second enemy within 15 s of a kill of the same side in that lane", () => {
		for (const { e, before } of roams()) {
			const first = before.filter(
				(b) =>
					b.zone === e.zone &&
					b.kind !== "roam" &&
					b.kills.length > 0 &&
					at(e) - at(b) >= 0 &&
					at(e) - at(b) <= 15,
			);
			expect(first.length).toBeGreaterThan(0);
			for (const k of e.kills)
				for (const b of first)
					expect(b.kills.map((x) => x.victim)).not.toContain(k.victim);
		}
	});

	it("vary in number between games", () => {
		const counts = new Set(
			games().map(
				({ events }) => events.filter((e) => e.kind === "roam").length,
			),
		);
		expect(counts.size).toBeGreaterThanOrEqual(3);
	});

	it("the roamer's own lane farms less that minute", () => {
		const state = { ...createMatch(matchSetup({ seed: 5 })), minute: 8 };
		const { farm, slots } = state.context;
		const mid = ROLES.indexOf("mid");
		const roam: MatchEvent = {
			game: 1,
			minute: 8,
			kind: "roam",
			side: "blue",
			zone: "lane-bot",
			second: 30,
			kills: [],
			gold: { blue: 0, red: 0 },
			chance: 6000,
			causes: [{ key: "roaming", points: 1 }],
			roamer: "mid",
		};
		const lost = deadNow(roam, slots, farm);
		expect(lost.blue[mid]).toBe(idiv((farm[mid] ?? 0) * 30, 60));
		expect(lost.blue.filter((_, i) => i !== mid).every((n) => n === 0)).toBe(
			true,
		);
		expect(lost.red.every((n) => n === 0)).toBe(true);
	});
});

/** Minute 8 of seed 5, with `change` on top. */
const early = (change: Partial<MatchState> = {}): MatchState => ({
	...createMatch(matchSetup({ seed: 5 })),
	minute: 8,
	...change,
});
/** `side`'s player in `role` with `value` of `key`. */
function withAttribute(
	state: MatchState,
	side: Side,
	role: Role,
	key: "roaming" | "lanePressure",
	value: number,
): MatchState {
	return {
		...state,
		context: {
			...state.context,
			[side]: {
				...state.context[side],
				[key]: { ...state.context[side][key], [role]: value },
			},
		},
	};
}

describe("V19 · what drives a roam", () => {
	it("the mid's roaming raises how often", () => {
		const low = withAttribute(early(), "blue", "mid", "roaming", 40);
		const high = withAttribute(early(), "blue", "mid", "roaming", 90);
		expect(roamChance(high, "blue", "bot", "mid")).toBeGreaterThan(
			roamChance(low, "blue", "bot", "mid"),
		);
	});

	it("the mid's lane pressure raises how often", () => {
		const low = withAttribute(early(), "blue", "mid", "lanePressure", 40);
		const high = withAttribute(early(), "blue", "mid", "lanePressure", 90);
		expect(roamChance(high, "blue", "top", "mid")).toBeGreaterThan(
			roamChance(low, "blue", "top", "mid"),
		);
	});

	it("a mid without priority in his lane roams less, but never never", () => {
		const own = early({ priority: { top: null, mid: "blue", bot: null } });
		const lost = early({ priority: { top: null, mid: "red", bot: null } });
		const without = roamChance(lost, "blue", "bot", "mid");
		expect(without).toBeLessThan(roamChance(own, "blue", "bot", "mid"));
		expect(without).toBeGreaterThan(0);
		const floor = withAttribute(
			withAttribute(lost, "blue", "mid", "roaming", 0),
			"blue",
			"mid",
			"lanePressure",
			0,
		);
		expect(roamChance(floor, "blue", "bot", "mid")).toBeGreaterThan(0);
	});

	it("the roamer's champion kind moves how often, by the pros' rate of that kind (user, 13-12)", () => {
		const withKind = (role: "mid" | "support", kind: ChampionKind | null) => {
			const state = early();
			return {
				...state,
				context: {
					...state.context,
					blue: {
						...state.context.blue,
						kinds: { ...state.context.blue.kinds, [role]: kind },
					},
				},
			};
		};
		for (const [role, lane] of [
			["mid", "bot"],
			["support", "mid"],
		] as const) {
			const base = roamChance(withKind(role, null), "blue", lane, role);
			CHAMPION_KINDS.forEach((kind, i) => {
				const factor = plays.roams.kinds[role][i] ?? 100;
				const chance = roamChance(withKind(role, kind), "blue", lane, role);
				const gap = chance - (base * factor) / 100;
				expect(gap < 0 ? -gap : gap, `${role} ${kind}`).toBeLessThanOrEqual(1);
			});
		}
	});

	it("roaming, lane pressure, anticipation and numbers are in the why, over ten real matchups", () => {
		const keys = new Set(
			Array.from({ length: 10 }, (_, seed) => {
				const state = { ...createMatch(scenario(0, seed, "real")), minute: 8 };
				return roamOdds(state, "blue", "mid", gameSecond(8, 30)).causes.map(
					(c) => c.key,
				);
			}).flat(),
		);
		for (const key of ["roaming", "lanePressure", "anticipation"])
			expect(keys).toContain(key);
		// The first kill left red a player down: blue roams in numbers.
		const state = early();
		const down = {
			...state.red.players.top,
			diedAt: gameSecond(8, 20),
			respawnAt: gameSecond(8, 50),
		};
		const short = early({
			red: { ...state.red, players: { ...state.red.players, top: down } },
		});
		const numbers = roamOdds(short, "blue", "mid", gameSecond(8, 30)).causes;
		expect(numbers.find((c) => c.key === "numbers")?.points).toBeGreaterThan(0);
	});
});

describe("roams are their own stream (V2)", () => {
	const state = early();
	/** The bot lane's events on seeds 0 to 1,999, with roams or without. */
	const play = (roaming: boolean) => {
		const [, , bot] = laneContests(VARIABLE);
		if (!bot) throw new Error("No bot lane contest");
		const contest = roaming ? withRoams(bot) : bot;
		return Array.from({ length: 2000 }, (_, seed): ContestEvent[] =>
			contest.resolve(
				{ ...state, context: { ...state.context, seed } },
				createRng(deriveSeed(seed, SCOPES.match, 1, 8, bot.id)),
				20,
			),
		);
	};

	it("a lane's own events are the same with roams or without; roams only add", () => {
		const plain = play(false);
		const roaming = play(true);
		expect(
			roaming.some((events) => events.some((e) => e.kind === "roam")),
		).toBe(true);
		expect(
			roaming.map((events) => events.filter((e) => e.kind !== "roam")),
		).toEqual(plain);
	});

	it("no enemy left in reach: no roam", () => {
		const [top] = laneContests(VARIABLE);
		if (!top) throw new Error("No top lane contest");
		// Every red player but the top is down through the minute.
		const red = {
			...state.red,
			players: Object.fromEntries(
				ROLES.map((role) => [
					role,
					role === "top"
						? state.red.players[role]
						: { ...state.red.players[role], diedAt: 0, respawnAt: 5000 },
				]),
			) as MatchState["red"]["players"],
		};
		const lonely = { ...state, red };
		for (let seed = 0; seed < 2000; seed++) {
			const events = withRoams(top).resolve(
				{ ...lonely, context: { ...lonely.context, seed } },
				createRng(deriveSeed(seed, SCOPES.match, 1, 8, top.id)),
				20,
			);
			expect(events.filter((e) => e.kind === "roam")).toEqual([]);
		}
	});

	it("draws from stream 48, never after 14:00 and only with the calendar's roams", () => {
		expect(CONTEST_IDS.roam).toBe(48);
		expect(VARIABLE.roams).toBe(true);
		const late = playMatch(
			matchSetup({ seed: 3 }),
			matchContests({ ...VARIABLE, roams: false }),
		);
		expect(late.events.some((e) => e.kind === "roam")).toBe(false);
	});
});

describe("the roamer's time away crosses nothing he did that minute (#1539)", () => {
	// The bot lane fights at second 40; blue's mid roams 1 to 8 s after its
	// kills, so his time away starts from second 11 to 18.
	const seen = gameSecond(8, 12);
	/** Blue's mid roams after the bot lane at second 40 of minute 8, seeds 0 to 1,999. */
	const midRoams = (state: MatchState) => {
		const [, , bot] = laneContests(VARIABLE);
		if (!bot) throw new Error("No bot lane contest");
		return Array.from({ length: 2000 }, (_, seed) =>
			withRoams(bot).resolve(
				{ ...state, context: { ...state.context, seed } },
				createRng(deriveSeed(seed, SCOPES.match, 1, 8, bot.id)),
				40,
			),
		)
			.flat()
			.filter(
				(e) => e.kind === "roam" && e.side === "blue" && e.roamer === "mid",
			);
	};
	/** The second of the game his time away starts at. */
	const left = (e: ContestEvent) =>
		max(gameSecond(8, 0), gameSecond(8, e.second) - ROAM_AWAY);

	it("without anything before, some mid roams would start their time away before second 12", () => {
		expect(midRoams(early()).some((e) => left(e) < seen)).toBe(true);
	});

	it("a mid who disputed his lane at second 12 leaves it only after: he loses no farm from before", () => {
		const state = early();
		const disputed = early({
			laneSeen: { ...state.laneSeen, mid: seen },
		} as Partial<MatchState>);
		const after = midRoams(disputed);
		expect(after.length).toBeGreaterThan(0);
		for (const e of after) expect(left(e)).toBeGreaterThanOrEqual(seen);
	});

	it("a mid in a kill at second 12, such as an earlier roam, never roams again within his time away", () => {
		const state = early();
		const mid = { ...state.blue.players.mid, busyUntil: seen };
		const busy = early({
			blue: { ...state.blue, players: { ...state.blue.players, mid } },
		});
		const after = midRoams(busy);
		expect(after.length).toBeGreaterThan(0);
		for (const e of after) expect(left(e)).toBeGreaterThanOrEqual(seen);
	});

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	it("over whole games, no roamer takes part in another kill during his time away", () => {
		for (const { e, roles, before } of roams()) {
			const from = max(gameSecond(e.minute, 0), at(e) - ROAM_AWAY);
			const roamer = { side: e.side, role: e.roamer };
			for (const b of before)
				for (const k of b.kills) {
					const when = at(b) + (k.fightSecond ?? 0);
					if (when <= from || when >= at(e)) continue;
					const taking = [k.killer, k.victim, ...k.assists].map((id) =>
						roles.get(id),
					);
					expect(taking).not.toContainEqual(roamer);
				}
		}
	});
});
