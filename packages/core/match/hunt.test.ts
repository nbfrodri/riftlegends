import { ROLES, type Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { CONTEST_IDS, SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { attribute } from "./attribution/attribute";
import { killGold } from "./bounty";
import { chaseOf } from "./contests/chase";
import { roll } from "./contests/contest";
import { HUNT_CONTEST, huntChance } from "./contests/hunt";
import { withKills } from "./events";
import { defended, outnumbered } from "./fixtures/defended";
import { sampleGames } from "./fixtures/sample-games";
import { matchSetup } from "./fixtures/setup";
import { gameSecond } from "./player-state";
import { applyEvents, createMatch, type MatchState, other } from "./state";

// Plan 45, E2 (#1396): hunts (`kill`), single pick-offs from 14:00.

const sample = sampleGames(200);
const { games } = sample;
// Who falls defending the nexus is a kill too, but no hunt (`nexus-defence`, #2073).
const hunts = lazy(() =>
	games().flatMap(({ events }) =>
		events.filter(
			(e) =>
				e.kind === "kill" && e.causes.every((c) => c.key !== "nexusDefence"),
		),
	),
);

it.each(sample.parts)(
	"plays the sample games from seed $from to $to",
	({ from, to, games }) => {
		expect(games()).toHaveLength(to - from);
	},
);

describe("V12 · hunts", () => {
	it("come only from 14:00, with one death or a chase's, in the victim's zone", () => {
		expect(hunts().length).toBeGreaterThan(100);
		for (const e of hunts()) {
			expect(gameSecond(e.minute, e.second)).toBeGreaterThanOrEqual(14 * 60);
			const again = e.causes.some((c) => c.key === "chaseAgain");
			expect(e.kills.length > 1).toBe(again);
			if (again) expect(e.causes.some((c) => c.key === "chase")).toBe(true);
			expect(e.causes.some((c) => c.points !== 0)).toBe(true);
			expect(e.zone.startsWith("lane-") || e.zone.startsWith("jungle-")).toBe(
				true,
			);
		}
	});

	it("are scored by a player who was up on a player who was up", () => {
		for (let seed = 0; seed < 60; seed++) {
			const { events } = games()[seed] as ReturnType<typeof games>[number];
			let state = createMatch(matchSetup({ seed }));
			for (const e of events) {
				if (e.kind === "kill") {
					const at = gameSecond(e.minute, e.second);
					expect(new Set(e.kills.map((k) => k.victim)).size).toBe(
						e.kills.length,
					);
					for (const k of e.kills) {
						const slot = state.context.slots;
						const killer = slot.get(k.killer);
						const victim = slot.get(k.victim);
						if (!killer || !victim) throw new Error("known players");
						expect(killer.side).toBe(e.side);
						expect(victim.side).toBe(other(e.side));
						for (const { side, index } of [killer, victim]) {
							const role = ROLES[index];
							if (!role) throw new Error("a role");
							expect(state[side].players[role].respawnAt).toBeLessThanOrEqual(
								at,
							);
						}
					}
				}
				state = applyEvents({ ...state, minute: e.minute }, [e]);
			}
		}
	});

	it("leave the conversion window as it was (user, 11-12)", () => {
		let hunts = 0;
		for (let seed = 0; seed < 60; seed++) {
			const { events } = games()[seed] as ReturnType<typeof games>[number];
			let state = createMatch(matchSetup({ seed }));
			for (const e of events) {
				const before = state.window;
				state = applyEvents({ ...state, minute: e.minute }, [e]);
				if (e.kind !== "kill") continue;
				hunts++;
				expect(state.window).toBe(before);
			}
		}
		expect(hunts).toBeGreaterThan(0);
	});

	it("never happen with every rival down", () => {
		const state = createMatch(matchSetup({ seed: 3 }));
		const down = (side: Side): MatchState["blue"]["players"] =>
			Object.fromEntries(
				ROLES.map((role) => [
					role,
					{ ...state[side].players[role], respawnAt: 99_999 },
				]),
			) as MatchState["blue"]["players"];
		const late = {
			...state,
			minute: 20,
			red: { ...state.red, players: down("red") },
		};
		for (let seed = 0; seed < 200; seed++) {
			const events = HUNT_CONTEST.resolve(
				{ ...late, context: { ...late.context, seed } },
				createRng(seed),
				30,
			);
			for (const e of events) expect(e.side).toBe("red");
		}
	});
});

describe("V17 · who is hunted", () => {
	const late = lazy(() => ({
		...createMatch(matchSetup({ seed: 9 })),
		minute: 20,
	}));
	const withSide = (
		state: MatchState,
		side: Side,
		change: Partial<MatchState["context"]["blue"]>,
	): MatchState => ({
		...state,
		context: {
			...state.context,
			[side]: { ...state.context[side], ...change },
		},
	});
	const hunted = (state: MatchState, side: Side) => {
		let count = 0;
		// Vision moves few hunts, about 1 in 300: fewer seeds can end in a tie.
		for (let seed = 0; seed < 20_000; seed++) {
			for (const e of HUNT_CONTEST.resolve(state, createRng(seed), 30))
				if (e.side === other(side)) count++;
		}
		return count;
	};
	const all = (value: number) =>
		Object.fromEntries(ROLES.map((role) => [role, value])) as Record<
			(typeof ROLES)[number],
			number
		>;

	const base = lazy(() => hunted(late(), "blue"));
	it("plays the hunts of a level side", () => {
		expect(base()).toBeGreaterThan(0);
	});

	it.each(["vision", "anticipation"] as const)(
		"a side with more %s is hunted less",
		(attribute) => {
			const better = withSide(late(), "blue", { [attribute]: all(90) });
			expect(hunted(better, "blue")).toBeLessThan(base());
		},
	);

	it("an aggressive side hunts more, and makes hunts more likely", () => {
		const base = hunted(late(), "red");
		const bold = withSide(late(), "blue", { aggression: 90 });
		expect(hunted(bold, "red")).toBeGreaterThan(base);
		expect(huntChance(bold)).toBeGreaterThan(huntChance(late()));
	});
});

describe("the chase of the players left (#1926)", () => {
	it.each([
		[5, 5, undefined, undefined],
		[5, 4, undefined, undefined],
		[1, 1, undefined, undefined],
		[5, 3, 1700, 3400],
		[3, 1, 1700, 3400],
		[5, 2, 4700, 4000],
		[5, 1, 3100, 4000],
		[4, 1, 3100, 4000],
	])(
		"%i against %i adds %s to the chance of a hunt and goes on with %s",
		(more, fewer, adds, again) => {
			const chase = (side: Side) => adds && { side, chance: adds, again };
			expect(chaseOf({ blue: more, red: fewer })).toEqual(chase("blue"));
			expect(chaseOf({ blue: fewer, red: more })).toEqual(chase("red"));
		},
	);

	/** A second past every hunt of these tests. */
	const LONG = 99_999;
	const late = lazy(() => ({
		...createMatch(matchSetup({ seed: 5 })),
		minute: 25,
	}));
	/** The hunts of 2,000 games in this state: what a hunt draws hangs from the game's seed. */
	const huntsOf = (state: MatchState) =>
		Array.from({ length: 2000 }, (_, seed) =>
			HUNT_CONTEST.resolve(
				{ ...state, context: { ...state.context, seed } },
				createRng(seed),
				30,
			),
		).flat();
	const chased = (events: ReturnType<typeof huntsOf>) =>
		events.filter((e) => e.causes.some((c) => c.key === "chase"));

	it("a team with two or more up over its rival hunts more, and the rest of the time as before", () => {
		const even = huntsOf(late()).length;
		expect(huntsOf(defended(late(), 4, LONG)).length).toBe(even);
		const two = huntsOf(defended(late(), 3, LONG)).length;
		expect(two).toBeGreaterThan(even);
		expect(huntsOf(defended(late(), 2, LONG)).length).toBeGreaterThan(two);
	});

	it("says so in the breakdown with a cause of no points, only for the team with more players up", () => {
		expect(chased(huntsOf(late()))).toEqual([]);
		for (const [side, state] of [
			["blue", defended(late(), 3, LONG)],
			["red", outnumbered(late(), 2, LONG)],
		] as const) {
			const events = huntsOf(state);
			const own = events.filter((e) => e.side === side);
			expect(own.length).toBeGreaterThan(100);
			expect(chased(events)).toEqual(own);
			for (const e of own)
				expect(e.causes).toContainEqual({ key: "chase", points: 0 });
		}
	});

	// A player still in the exchange before is on his feet: the pros' rates
	// count only the dead out (#1983).
	it("is none when the rival's missing players are only busy: it hunts as often as with everyone up", () => {
		const { red, ...rest } = late();
		const busy: MatchState = {
			...rest,
			red: {
				...red,
				players: Object.fromEntries(
					ROLES.map((role, i) => [
						role,
						{ ...red.players[role], busyUntil: i < 3 ? LONG : 0 },
					]),
				) as typeof red.players,
			},
		};
		const events = huntsOf(busy);
		expect(events).toHaveLength(huntsOf(late()).length);
		expect(chased(events)).toEqual([]);
	});

	describe("can kill more than one (#1983)", () => {
		const again = (events: ReturnType<typeof huntsOf>) =>
			events.filter((e) => e.kills.length > 1);

		it("kills one more, and says so, only when it is a chase and its side wins it", () => {
			expect(again(huntsOf(late()))).toEqual([]);
			for (const alive of [3, 2]) {
				const events = huntsOf(defended(late(), alive, LONG));
				const more = again(events);
				expect(more.length).toBeGreaterThan(50);
				expect(
					events.filter((e) => e.side === "red" && e.kills.length > 1),
				).toEqual([]);
				for (const e of events)
					expect(e.causes.some((c) => c.key === "chaseAgain")).toBe(
						e.kills.length > 1,
					);
			}
		});

		it("never kills more than are left, nor one twice, each at most 15 s after the one before", () => {
			for (const alive of [1, 2, 3]) {
				const state = defended(late(), alive, LONG);
				const { players } = state.context.red;
				const up = ROLES.slice(0, alive).map((role) => players[role]);
				for (const e of huntsOf(state).filter((e) => e.side === "blue")) {
					const victims = e.kills.map((k) => k.victim);
					expect(new Set(victims).size).toBe(victims.length);
					expect(up).toEqual(expect.arrayContaining(victims));
					const seconds = e.kills.map((k) => k.fightSecond ?? 0);
					seconds.slice(1).forEach((at, i) => {
						expect(at - (seconds[i] as number)).toBeGreaterThanOrEqual(0);
						expect(at - (seconds[i] as number)).toBeLessThanOrEqual(15);
					});
				}
			}
		});

		it("pays each kill", () => {
			const { economy } = late().context.rules;
			for (const e of huntsOf(defended(late(), 3, LONG)))
				expect(e.gold[e.side]).toBe(killGold(e.kills, economy));
		});

		/** The chases blue wins over the first three of red, each with its game's state. */
		const chases = lazy(() => {
			const base = defended(late(), 3, LONG);
			return Array.from({ length: 2000 }, (_, seed) => {
				const state = { ...base, context: { ...base.context, seed } };
				return HUNT_CONTEST.resolve(state, createRng(seed), 30)
					.filter((e) => e.side === "blue")
					.map((e) => ({ state, kills: e.kills }));
			}).flat();
		});

		it("goes on after each kill while someone is left, on the chase's own stream", () => {
			for (const { state, kills } of chases()) {
				const { seed, game } = state.context;
				const rng = createRng(
					deriveSeed(seed, SCOPES.match, game, state.minute, CONTEST_IDS.chase),
				);
				let expected = 1;
				while (expected < 3 && roll(rng, 3400)) expected++;
				expect(kills).toHaveLength(expected);
			}
			expect(chases().some(({ kills }) => kills.length === 3)).toBe(true);
		});

		it("counts each kill for who takes the next one", () => {
			let moved = 0;
			for (const { state, kills } of chases()) {
				const [first, second] = kills;
				if (!first || !second) continue;
				const killer = (of: MatchState) =>
					of.context.blue.players[
						attribute(
							of,
							"blue",
							{ kind: "skirmish" },
							{ contest: CONTEST_IDS.hunt, event: 0, kill: 1 },
							ROLES,
						).killer
					];
				const counted = killer(withKills(state, [first.killer]));
				expect(second.killer).toBe(counted);
				if (counted !== killer(state)) moved++;
			}
			expect(moved).toBeGreaterThan(0);
		});

		it("says that a melee support is likelier to die when one does", () => {
			const base = defended(late(), 3, LONG);
			const { players } = base.red;
			const state: MatchState = {
				...base,
				context: {
					...base.context,
					red: {
						...base.context.red,
						melee: { ...base.context.red.melee, support: true },
					},
				},
				red: {
					...base.red,
					players: {
						...players,
						jungle: players.support,
						support: players.jungle,
					},
				},
			};
			const support = state.context.red.players.support;
			const more = again(huntsOf(state));
			expect(more.length).toBeGreaterThan(50);
			for (const e of more)
				expect(e.causes.some((c) => c.key === "melee")).toBe(
					e.kills.some((k) => k.victim === support),
				);
			const died = more.filter((e) =>
				e.kills.some((k) => k.victim === support),
			);
			expect(died.length).toBeGreaterThan(0);
			expect(died.length).toBeLessThan(more.length);
		});
	});
});
