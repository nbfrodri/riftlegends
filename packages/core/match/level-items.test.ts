import {
	type MatchEvent,
	mapSnapshot,
	matchEndedFact,
	ROLES,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { lazy } from "../test/lazy";
import { edge } from "./contests/edge";
import { respawnTime } from "./death-timer";
import { earnPassive } from "./economy";
import { levelOf } from "./experience";
import { leveled, progressed } from "./fixtures/progress";
import { matchSetup } from "./fixtures/setup";
import { hasteOf, itemsIn } from "./items";
import { MATCH_CONTESTS, playMatch, playMinute } from "./loop";
import { playGame } from "./play";
import { gameSecond, timeDeaths } from "./player-state";
import { playerPoints, upAt, weightsOf } from "./presence";
import { createMatch, type MatchState } from "./state";
import {
	ESTIMATED_ULT,
	ultCooldown,
	ultimatesIn,
	ultRank,
	ultStatus,
} from "./ultimates";

const base = lazy(() => createMatch(matchSetup()));
const AT = gameSecond(20, 0);
const at20 = () => ({ ...base(), minute: 20 }) as MatchState;
const xpFor = (state: MatchState, level: number) =>
	level <= 1 ? 0 : (state.context.rules.experience.levels[level - 2] as number);

describe("L3 · experience and level along a game (#338)", () => {
	it("never go down for any player, and the level stays within 1 to 18", () => {
		for (const seed of [1, 2, 3, 7, 42]) {
			const { snapshots } = playMatch(matchSetup({ seed }), MATCH_CONTESTS);
			const levels = snapshots.map((s) => s.players.map((p) => p.level ?? 0));
			expect(levels[0]).toEqual(Array.from({ length: 10 }, () => 1));
			for (let m = 1; m < levels.length; m++) {
				levels[m]?.forEach((level, i) => {
					expect(level).toBeGreaterThanOrEqual(levels[m - 1]?.[i] ?? 1);
					expect(level).toBeLessThanOrEqual(18);
				});
			}
			for (const level of levels.at(-1) ?? []) expect(level).toBeGreaterThan(5);
		}
	});

	it("farms by role: the top is ahead of the support at minute 10", () => {
		const { snapshots } = playMatch(matchSetup({ seed: 7 }), MATCH_CONTESTS);
		const minute10 = snapshots[10]?.players ?? [];
		const top = minute10[0]?.level ?? 0;
		const support = minute10[4]?.level ?? 0;
		expect(top).toBeGreaterThan(support);
	});
});

describe("L2 · a player down loses the experience of those seconds (#338)", () => {
	it("earns less in a minute he spends dead", () => {
		const state = base();
		const dead: MatchState = {
			...state,
			minute: 5,
			blue: {
				...state.blue,
				players: {
					...state.blue.players,
					top: {
						...state.blue.players.top,
						diedAt: gameSecond(6, 0),
						respawnAt: gameSecond(6, 30),
					},
				},
			},
		};
		const alive = { ...state, minute: 5 };
		const { state: after } = playMatchMinute(dead);
		const { state: control } = playMatchMinute(alive);
		const farm = state.context.rules.experience.farm.top;
		const lost = (control.blue.xp[0] as number) - (after.blue.xp[0] as number);
		expect(lost).toBe(farm / 2);
	});
});

/** One minute with no contest: only the farm. */
const playMatchMinute = (state: MatchState) => playMinute(state, []);

describe("L4 · the death timer and the ultimate follow each player's level (#338)", () => {
	const fight = (victim: string): MatchEvent => ({
		game: 1,
		minute: 20,
		second: 0,
		kind: "fight",
		side: "red",
		zone: "dragon-pit",
		kills: [{ killer: "x", victim, assists: [] }],
		gold: { blue: 0, red: 0 },
		chance: 5000,
		causes: [],
	});

	it("times a death by the victim's own level", () => {
		const state = progressed(
			progressed(at20(), "blue", "top", { xp: xpFor(at20(), 6) }),
			"red",
			"top",
			{ xp: xpFor(at20(), 16) },
		);
		const { deathTimer } = state.context.rules;
		const blueTop = state.context.blue.players.top;
		const redTop = state.context.red.players.top;
		expect(timeDeaths(state, fight(blueTop)).kills[0]?.respawnAt).toBe(
			respawnTime(deathTimer, 6, AT),
		);
		expect(timeDeaths(state, fight(redTop)).kills[0]?.respawnAt).toBe(
			respawnTime(deathTimer, 16, AT),
		);
	});

	it("learns the ultimate at level 6 of the player, not of his role", () => {
		const five = progressed(at20(), "blue", "mid", {
			xp: xpFor(at20(), 6) - 1,
		});
		const six = progressed(five, "red", "mid", { xp: xpFor(at20(), 6) });
		expect(ultStatus(six, "blue", "mid", AT)).toBe("locked");
		expect(ultStatus(six, "red", "mid", AT)).toBe("ready");
	});

	it("puts an ultimate back after its rank's cooldown with the haste of the items owned", () => {
		const rich = progressed(leveled(at20(), 11), "blue", "mid", {
			gold: 40_000,
		});
		const { items } = rich.context.rules;
		const build = rich.context.blue.builds.mid;
		const spent = ultimatesIn(
			rich,
			"lane",
			weightsOf(rich.context.rules, "lane", "mid"),
			upAt(rich, AT),
			AT,
		).spent?.blue.find(({ role }) => role === "mid");
		expect(spent?.readyAt).toBe(
			AT +
				ultCooldown(
					rich.context.blue.ultimates.mid.tenths ?? ESTIMATED_ULT,
					ultRank(11) as 2,
					hasteOf(build, items),
				),
		);
		expect(hasteOf(build, items)).toBeGreaterThan(0);
	});
});

describe("P1 · levels and items over the rival of the same role (#338)", () => {
	const lane = (state: MatchState) => edge(state, "lane", {}, "top", AT).causes;
	const points = (state: MatchState, key: string) =>
		lane(state).find((cause) => cause.key === key)?.points ?? 0;

	it("adds nothing with the same level and items", () => {
		const even = leveled(at20(), 9);
		expect(points(even, "levels")).toBe(0);
		expect(points(even, "items")).toBe(0);
	});

	it("is worth each level and item of difference, a share of the player in the contest", () => {
		const state = leveled(at20(), 9);
		const ahead = progressed(state, "blue", "top", {
			xp: xpFor(state, 11),
			gold: state.context.rules.items.fighter.cost,
		});
		const { spikes } = state.context.rules;
		const player = playerPoints("lane", 10_000);
		expect(points(ahead, "levels")).toBe((player * 2 * spikes.level) / 10_000);
		expect(points(ahead, "items")).toBe((player * spikes.item) / 10_000);
		const behind = progressed(state, "red", "top", { xp: xpFor(state, 11) });
		expect(points(behind, "levels")).toBe(
			-(player * 2 * spikes.level) / 10_000,
		);
	});

	it("leaves a rival who is down to the numbers", () => {
		const state = progressed(leveled(at20(), 9), "blue", "top", {
			xp: xpFor(at20(), 12),
		});
		const down: MatchState = {
			...state,
			red: {
				...state.red,
				players: {
					...state.red.players,
					top: { ...state.red.players.top, respawnAt: AT + 30 },
				},
			},
		};
		const causes = edge(down, "fight", {}, undefined, AT).causes;
		expect(causes.find((c) => c.key === "levels")).toBeUndefined();
	});
});

describe("P2 · level and items in the snapshots and the result (#338)", () => {
	it("shows each player's level and items each minute and at the end", () => {
		const { snapshots, facts, state } = playGame(matchSetup({ seed: 11 }));
		for (const snapshot of snapshots) mapSnapshot.parse(snapshot);
		const last = snapshots.at(-1);
		const ended = z
			.object(matchEndedFact)
			.parse(facts.find((f) => f.type === "match.ended"));
		for (const side of ["blue", "red"] as const) {
			ROLES.forEach((role, i) => {
				const id = state.context[side].players[role];
				const line = ended.players.find((p) => p.player === id);
				const level = levelOf(
					state[side].xp[i] as number,
					state.context.rules.experience.levels,
				);
				expect(line?.level).toBe(level);
				expect(last?.players.find((p) => p.player === id)?.level).toBe(level);
				expect(line?.items?.length).toBeGreaterThan(0);
				expect(line?.items).toEqual(
					last?.players.find((p) => p.player === id)?.items,
				);
			});
		}
	});
});

describe("O5 · items only with the gold already earned (#338)", () => {
	it("the passive income of the minute being played buys nothing until the minute ends", () => {
		// The loop credits a minute's farm as it begins and a death in it takes
		// part back, so an item bought with it could count and then vanish.
		const before = { ...base(), minute: 4 } as MatchState;
		const first = before.context.blue.builds
			.top[0] as keyof MatchState["context"]["rules"]["items"];
		const cost = before.context.rules.items[first].cost;
		const state = progressed(before, "blue", "top", { gold: cost - 1 });
		const during = {
			...state,
			minute: 5,
			blue: earnPassive(state, "blue", 5),
		} as MatchState;
		expect(during.blue.paid[0]).toBeGreaterThanOrEqual(cost);
		expect(itemsIn(during, "blue", "top")).toEqual([]);
		expect(itemsIn(playMinute(state, []).state, "blue", "top")).toEqual([
			first,
		]);
	});
});
