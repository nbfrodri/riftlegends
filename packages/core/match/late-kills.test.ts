import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { scenario } from "./calibration/scenarios";
import type { Contest, ContestEvent } from "./contests/contest";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, matchDuration, playMatch } from "./loop";
import { killSecond } from "./player-state";
import { minuteOf, other } from "./state";
import { trackPlayerStats } from "./stats";

// A fight or a chase spreads its kills over time and the nexus can fall
// between two of them: those after it never happen (#1991).

type Game = ReturnType<typeof playMatch>;
type Kill = MatchEvent["kills"][number];

/** The kills in a row each player has at the end, counted from the events. */
function streaksOf(events: readonly MatchEvent[]) {
	const streaks = new Map<string, number>();
	for (const { killer, victim } of events.flatMap(({ kills }) => kills)) {
		streaks.delete(victim);
		streaks.set(killer, (streaks.get(killer) ?? 0) + 1);
	}
	return streaks;
}

/** The game ends with its nexus and its state is what its events add up to. */
function expectSettled({ state, events, snapshots }: Game, label: string) {
	const nexus = events.at(-1);
	expect(nexus?.kind, label).toBe("nexus");
	const end = matchDuration(nexus);
	const { context, plays } = state;
	for (const event of events) {
		for (const kill of event.kills)
			expect(killSecond(event, kill), label).toBeLessThanOrEqual(end);
		// No mark speaks of a kill that is not there.
		const fell = event.kills.map(({ victim }) => victim);
		const marked = (mark: string) =>
			event.causes.some(({ key }) => key === mark);
		if (marked("chaseAgain")) expect(fell.length, label).toBeGreaterThan(1);
		if (marked("melee"))
			expect(fell, label).toContain(context[other(event.side)].players.support);
	}

	const stats = trackPlayerStats(context, context.rules);
	for (const event of events) stats.record(event);
	const lines = stats.at(minuteOf(end), ({ side, role }, line, gold) => ({
		...line,
		side,
		role,
		gold,
	}));
	for (const side of ["blue", "red"] as const) {
		const own = lines.filter((line) => line.side === side);
		const sum = (of: "gold" | "kills") =>
			own.reduce((total, line) => total + line[of], 0);
		expect(
			own.map(({ gold }) => gold),
			label,
		).toEqual(state[side].paid);
		expect(sum("gold"), label).toBe(state[side].gold);
		expect(sum("kills"), label).toBe(state[side].kills);
		const last = snapshots.at(-1);
		expect(last?.[side].gold, label).toBe(state[side].gold);
		expect(last?.[side].kills, label).toBe(state[side].kills);
	}
	expect(plays.streaks, label).toEqual(streaksOf(events));
}

describe("no kill comes after the nexus (#1991)", () => {
	it.each([
		["a chase that aces the rival 3 s after it", 30_201],
		["a fight that aces the rival 3 s after it", 30_910],
		["a chase that kills again 3 s after it", 12_408],
		["a fight with two kills after it", 12_297],
		["a fight of the minute before, still on as it falls", 16_205],
	])("in a real game with %s", (_, seed) => {
		expectSettled(
			playMatch(scenario(0, seed, "real"), MATCH_CONTESTS),
			`seed ${seed}`,
		);
	});

	/** A contest of the tests, once, at a fixed second. */
	const once = (
		id: number,
		minute: number,
		second: number,
		event: Omit<ContestEvent, "second" | "chance" | "causes"> &
			Partial<Pick<ContestEvent, "causes">>,
	): Contest => ({
		id,
		due: (state) => state.minute === minute,
		window: () => [second, second + 1],
		resolve: () => [{ causes: [], ...event, second, chance: 5000 }],
	});
	const setup = matchSetup();
	const { kill: killGold, assist } = setup.match.rules.economy;
	const { blue, red } = playMatch(setup, [
		once(1, 1, 0, {
			kind: "nexus",
			side: "blue",
			zone: "base-red",
			kills: [],
			gold: { blue: 0, red: 0 },
		}),
	]).state.context;
	const players = [
		...ROLES.map((role) => ({ id: blue.players[role], side: "blue" as Side })),
		...ROLES.map((role) => ({ id: red.players[role], side: "red" as Side })),
	];
	const rivals = (side: Side) => players.filter((p) => p.side !== side);

	/**
	 * The kills of two fights: who falls, to which rival, which of its four
	 * teammates assist and the seconds since the last one. Nobody falls in both.
	 */
	const twoFights = fc
		.tuple(
			fc.shuffledSubarray(players, { minLength: 2 }),
			fc.nat(8),
			fc.array(fc.nat(15), { minLength: 10, maxLength: 10 }),
			fc.array(fc.nat(4), { minLength: 10, maxLength: 10 }),
			fc.array(fc.subarray([0, 1, 2, 3]), { minLength: 10, maxLength: 10 }),
		)
		.map(([victims, cut, gaps, picks, helpers]) => {
			const split = 1 + (cut % (victims.length - 1));
			const kills = (from: number, to: number) => {
				let at = 0;
				return victims.slice(from, to).map(({ id, side }, i): Kill => {
					if (i > 0) at += gaps[from + i] as number;
					const foes = rivals(side).map((rival) => rival.id);
					const [killer] = foes.splice(picks[from + i] as number, 1);
					const assists = foes.filter((_, helper) =>
						helpers[from + i]?.includes(helper),
					);
					return {
						killer: killer as string,
						victim: id,
						assists,
						fightSecond: at,
					};
				});
			};
			return [kills(0, split), kills(split, victims.length)] as const;
		});

	const fight = (id: number, second: number, kills: readonly Kill[]) => {
		const gold = { blue: 0, red: 0 };
		for (const { killer, assists } of kills)
			gold[players.find((p) => p.id === killer)?.side as Side] +=
				killGold + (assists.length > 0 ? assist : 0);
		return once(id, 3, second, {
			kind: "fight",
			side: "blue",
			zone: "lane-mid",
			kills: [...kills],
			gold,
			causes: [
				...(kills.length > 1 ? [{ key: "chaseAgain", points: 0 }] : []),
				...(kills.some(({ victim }) => victim === red.players.support)
					? [{ key: "melee", points: 0 }]
					: []),
			],
		});
	};

	it("the game is the one in which those kills were never told", async () => {
		await fc.assert(
			fc.property(
				fc.nat(59),
				fc.nat(59),
				twoFights,
				fc.integer({ min: 1, max: 75 }),
				(first, second, [one, two], wait) => {
					// The nexus falls after both fights start, in their minute or later.
					const nexus = 120 + (first > second ? first : second) + wait;
					const minute = minuteOf(nexus + 1);
					const game = (cut: number) => {
						const until = (start: number, kills: readonly Kill[]) =>
							kills.filter((k) => 120 + start + (k.fightSecond ?? 0) <= cut);
						return playMatch(setup, [
							fight(1, first, until(first, one)),
							fight(2, second, until(second, two)),
							once(3, minute, nexus - 60 * (minute - 1), {
								kind: "nexus",
								side: "blue",
								zone: "base-red",
								kills: [],
								gold: { blue: 0, red: 0 },
							}),
						]);
					};
					const played = game(Number.POSITIVE_INFINITY);
					const { events, snapshots, state } = game(nexus);
					expect(played.events).toEqual(events);
					expect(played.snapshots).toEqual(snapshots);
					// The window of the last fight is not read once the game is over.
					expect({ ...played.state, window: null }).toEqual({
						...state,
						window: null,
					});
					expectSettled(played, "the played one");
				},
			),
		);
	});
});
