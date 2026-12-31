import { type MatchEvent, ROLES, type Role } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { idiv } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import type { Contest, ContestEvent } from "./contests/contest";
import { edge } from "./contests/edge";
import { kill } from "./contests/lane";
import { respawnTime } from "./death-timer";
import { paidByRole } from "./economy";
import { fictionalMatchContent } from "./fixtures/content";
import { progressed } from "./fixtures/progress";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch, playMinute } from "./loop";
import { createMatch } from "./state";

type Kill = MatchEvent["kills"][number];

const base = lazy(() => createMatch(matchSetup()));
const rules = fictionalMatchContent.rules.economy;
const blueKill = (assists: readonly ["jungle", "support"] | [] = []) =>
	kill(base(), "blue", "top", "top", assists);
const redKill = lazy(() => kill(base(), "red", "top", "top", []));
const event = (
	kills: Kill[],
	options: Partial<ContestEvent> = {},
): ContestEvent => ({
	kind: "fight",
	zone: "baron-pit",
	side: "blue",
	second: 0,
	chance: 5000,
	causes: [],
	gold: {
		blue: rules.kill + (kills[0]?.assists.length ? rules.assist : 0),
		red: 0,
	},
	kills,
	...options,
});
const contest = (e: ContestEvent, id = 100): Contest => ({
	id,
	due: () => true,
	resolve: () => [e],
});

/** Contests resolve by the second of their own stream (plan 08, #528). */
const resolvesFirst = (ids: readonly number[]) =>
	[...ids].sort((a, b) => secondOf(a) - secondOf(b) || a - b) as [
		number,
		number,
	];
const secondOf = (id: number) =>
	int(createRng(deriveSeed(42, SCOPES.match, 1, 1, id)), 0, 59);

test("first blood pays the killer and a single shared extra assist bag", () => {
	const [early, late] = resolvesFirst([100, 101]);
	const {
		events: [first, second],
		state,
	} = playMinute(base(), [
		contest(event([blueKill()], { second: 30 }), late),
		contest(event([blueKill(["jungle", "support"])], { second: 10 }), early),
	]);
	expect(first?.kills[0]).toMatchObject({
		firstBlood: { killerGold: 100, assistGold: 50 },
	});
	expect(second?.kills[0]).not.toHaveProperty("firstBlood");
	expect(first?.gold.blue).toBe(rules.kill + rules.assist + 150);
	if (!first) throw new Error("missing first contest");
	expect(paidByRole(first, base().context.slots, rules).blue).toEqual([
		rules.kill + 100,
		(rules.assist + 50) / 2,
		0,
		0,
		(rules.assist + 50) / 2,
	]);
	const passive = state.context.farm.blue.reduce((sum, gold) => sum + gold, 0);
	expect(state.blue.gold).toBe(
		passive + (first.gold.blue + (second?.gold.blue ?? 0)),
	);
});

/** What a kill pays by the level of its victim, 1 to 18 (patch 26.01, #1301). */
const BY_LEVEL = [
	300, 300, 300, 300, 300, 300, 310, 320, 330, 340, 350, 360, 370, 380, 390,
	400, 410, 420,
];

test.each(BY_LEVEL.map((pays, i) => [i + 1, pays] as const))(
	"a kill of a level %i pays %i, and half of it to share among who assisted",
	(level, pays) => {
		const { slots } = base().context;
		// Red's top is the only one of that level: the killer's does not count.
		const { levels } = base().context.rules.experience;
		const xp = levels[level - 2] ?? 0;
		// Not the first kill of the game, which pays its own.
		const killed = { ...base(), blue: { ...base().blue, kills: 1 } };
		const state = progressed(killed, "red", "top", { xp });
		const {
			events: [helped],
		} = playMinute(state, [contest(event([blueKill(["jungle", "support"])]))]);
		if (!helped) throw new Error("missing kill");
		expect(helped.gold.blue).toBe(pays + pays / 2);
		expect(paidByRole(helped, slots, rules).blue).toEqual([
			pays,
			pays / 2 - idiv(pays, 4),
			0,
			0,
			idiv(pays, 4),
		]);
		const {
			events: [alone],
		} = playMinute(state, [contest(event([blueKill()]))]);
		if (!alone) throw new Error("missing kill");
		expect(alone.gold.blue).toBe(pays);
		expect(paidByRole(alone, slots, rules).blue).toEqual([pays, 0, 0, 0, 0]);
	},
);

test("shutdown gold grows with a surviving spree and resets on death", async () => {
	await fc.assert(
		fc.property(fc.integer({ min: 1, max: 12 }), (length) => {
			let state = base();
			for (let count = 1; count <= length; count++) {
				const step = playMinute(state, [contest(event([blueKill()]))]);
				if (count >= 3 && count <= 8)
					expect(step.events[0]?.kills[0]).toHaveProperty("spree", count);
				state = step.state;
			}
			if (length >= 3) {
				const causes = edge(state, "fight").causes;
				expect(
					causes.find(({ key }) => key === "killingSpree")?.points,
				).toBeGreaterThan(0);
				expect(
					causes.find(({ key }) => key === "shutdownRisk")?.points,
				).toBeLessThan(0);
			}
			const counter = contest(
				event([redKill()], {
					side: "red",
					gold: { blue: 0, red: rules.kill },
				}),
			);
			const {
				state: ended,
				events: [shutdown],
			} = playMinute(state, [counter]);
			if (!shutdown) throw new Error("missing counterkill");
			const bounty =
				[0, 0, 150, 300, 400, 500, 600, 700][(length < 8 ? length : 8) - 1] ??
				0;
			if (bounty) expect(shutdown.kills[0]).toHaveProperty("shutdown", bounty);
			else expect(shutdown.kills[0]).not.toHaveProperty("shutdown");
			// The kills behind the spree also raised who falls now over level 6.
			const levelGold = shutdown.kills[0]?.levelGold ?? 0;
			expect(shutdown.gold.red).toBe(rules.kill + levelGold + bounty);
			expect(paidByRole(shutdown, base().context.slots, rules).red).toEqual([
				rules.kill + levelGold + bounty,
				0,
				0,
				0,
				0,
			]);
			expect(
				playMinute(ended, [counter]).events[0]?.kills[0],
			).not.toHaveProperty("shutdown");
		}),
	);
});

/** Red's `victims` fall to blue's top, one each second from the first. */
const falls = (victims: readonly Role[], assists: readonly Role[] = []) =>
	victims.map((victim, i) => ({
		...kill(base(), "blue", "top", victim, assists),
		fightSecond: i,
	}));

test("an ace is the kill that leaves the five opponents down, whatever order they fell in", async () => {
	await fc.assert(
		fc.property(
			fc.shuffledSubarray([...ROLES], { minLength: 1 }),
			(victims) => {
				const [{ kills } = { kills: [] }] = playMinute(base(), [
					contest(event(falls(victims).reverse())),
				]).events;
				const aces = kills.filter((casualty) => "ace" in casualty);
				expect(aces).toHaveLength(victims.length === 5 ? 1 : 0);
				if (aces.length) expect(aces[0]?.fightSecond).toBe(4);
			},
		),
	);
});

test("an opponent who assists after dying is still down for the ace (#540)", () => {
	const deaths: Kill[] = falls(ROLES);
	// Red's top, the first to fall, assists the kill of blue's mid.
	deaths.splice(2, 0, {
		...kill(base(), "red", "bot", "mid", ["top"]),
		fightSecond: 2,
	});
	const [fight] = playMinute(base(), [contest(event(deaths))]).events;
	expect(fight?.kills.map((casualty) => "ace" in casualty)).toEqual([
		false,
		false,
		false,
		false,
		false,
		true,
	]);
	expect(fight?.causes).toContainEqual({ key: "ace", points: 0 });
});

test("a kill outside the fight completes the ace while the others are still down (#540)", async () => {
	const [early, late] = resolvesFirst([100, 101]);
	const respawn = respawnTime(fictionalMatchContent.rules.deathTimer, 1, 0);
	await fc.assert(
		fc.property(
			fc.subarray([...ROLES], { minLength: 1, maxLength: 4 }),
			fc.integer({ min: 1, max: 2 * respawn }),
			(first, second) => {
				const rest = ROLES.filter((role) => !first.includes(role));
				const together = (victims: readonly Role[]) =>
					victims.map((victim) => kill(base(), "blue", "top", victim, []));
				const [, last] = playMinute(base(), [
					contest(event(together(first)), early),
					contest(
						event(together(rest), { kind: "kill", zone: "lane-mid", second }),
						late,
					),
				]).events;
				const aces = last?.kills.filter((casualty) => "ace" in casualty);
				expect(aces).toHaveLength(second < respawn ? 1 : 0);
			},
		),
	);
});

/** The minute's aces: when each fell, and the events that tell one. */
const acesOf = (events: readonly MatchEvent[]) => ({
	seconds: events.flatMap((e) =>
		e.kills
			.filter((casualty) => "ace" in casualty)
			.map((casualty) => e.second + (casualty.fightSecond ?? 0)),
	),
	told: events
		.filter((e) => e.causes.some(({ key }) => key === "ace"))
		.map((e) => e.second),
});
/** Red's `victims` fall one by one at `seconds`, in a fight that starts with the first. */
const fightOf = (victims: readonly Role[], seconds: readonly number[]) => {
	const start = seconds[0] ?? 0;
	return event(
		falls(victims).map((casualty, i) => ({
			...casualty,
			fightSecond: (seconds[i] ?? 0) - start,
		})),
		{ second: start },
	);
};

test("the deaths of a gank and its trades make one ace between them (#540)", () => {
	const gank = fightOf(["top", "jungle", "mid"], [10, 11, 12]);
	const trade = fightOf(["bot", "support"], [14, 15]);
	const { events } = playMinute(base(), [
		{ id: 100, due: () => true, resolve: () => [gank, trade] },
	]);
	expect(acesOf(events)).toEqual({ seconds: [15], told: [14] });
});

test("a death told later but earlier in the game completes the ace of a fight (#540)", () => {
	const [early, late] = resolvesFirst([100, 101]);
	const fight = fightOf(["top", "jungle", "mid", "bot"], [10, 11, 12, 19]);
	const { events } = playMinute(base(), [
		contest(fight, early),
		contest(fightOf(["support"], [16]), late),
	]);
	expect(acesOf(events)).toEqual({ seconds: [19], told: [10] });
});

test("each player's kills of the game add up, his deaths included, and an execution gives none (#540)", () => {
	const executed = { ...blueKill(), killer: "a-turret" };
	const { state } = playMinute(base(), [
		contest(event([blueKill()]), 100),
		contest(event([redKill()], { side: "red" }), 101),
		contest(event([executed]), 102),
	]);
	const next = playMinute(state, [contest(event([blueKill()]))]).state;
	const { blue, red } = base().context;
	expect(next.plays.kills).toEqual(
		new Map([
			[blue.players.top, 2],
			[red.players.top, 1],
		]),
	);
});

test("solo kills pay extra lane gold and give experience pressure only in the winning lane", () => {
	const [first, second] = resolvesFirst([100, 101]);
	const duel = event([blueKill()], { kind: "lane", zone: "lane-top" });
	const solo = playMinute(base(), [
		contest(duel, first),
		contest(
			event([blueKill()], { kind: "gank", zone: "lane-top", second: 10 }),
			second,
		),
	]);
	expect(solo.events[0]?.kills[0]).toHaveProperty("soloKill", true);
	expect(solo.events[0]?.gold.blue).toBe(rules.kill + 100 + 50);
	expect(solo.events[1]?.kills[0]).not.toHaveProperty("soloKill");
	expect(edge(solo.state, "lane", {}, "top", 200).causes).toContainEqual({
		key: "soloExperience",
		points: expect.any(Number),
	});
	expect(
		edge(solo.state, "lane", {}, "mid", 200).causes.map(({ key }) => key),
	).not.toContain("soloExperience");
});

/**
 * The seeds a property of 100 runs draws, each once: fast-check repeats some.
 * Stolen barons are rare: since #1254 most come from a won fight, where few
 * are stolen (#1924). Seeds 116 and 152 have theirs.
 */
const stealSeeds = [
	...new Set([
		116,
		152,
		...(await fc.sample(fc.integer({ min: 0, max: 5000 }), {
			numRuns: 98,
			seed: 508,
		})),
	]),
];
/** Their games, in blocks played once, so no single test pays for all (#1967). */
const stealGames = Array.from({ length: 6 }, (_, block) =>
	lazy(() =>
		stealSeeds
			.filter((_, i) => i % 6 === block)
			.map((seed) => ({
				seed,
				...playMatch(matchSetup({ seed }), MATCH_CONTESTS),
			})),
	),
);
const stealsOf = ({ events }: { readonly events: readonly MatchEvent[] }) =>
	events.flatMap((e) =>
		"steal" in e && e.steal ? [{ ...e, steal: e.steal }] : [],
	);

test.each(stealGames.map((games, block) => [block, games] as const))(
	"a steal can only award a pit objective and its actual buff to the opposing jungler's team, block %i",
	(_, games) => {
		for (const game of games()) {
			const label = `seed ${game.seed}`;
			const kills = game.events.flatMap((e) => e.kills);
			expect(kills[0], label).toHaveProperty("firstBlood");
			expect(
				kills.filter((k) => "firstBlood" in k),
				label,
			).toHaveLength(1);
			for (const e of stealsOf(game)) {
				expect(["dragon", "baron", "herald"], label).toContain(e.kind);
				expect(e.steal, label).toMatchObject({
					controllingSide: e.side === "blue" ? "red" : "blue",
					jungler: base().context[e.side].players.jungle,
				});
				if (e.kind !== "baron") continue;
				expect(e.gold[e.side], label).toBe(
					rules.baron.killer + 5 * rules.baron.each,
				);
				expect(
					game.snapshots[e.minute]?.[e.side].buffs.baron,
					label,
				).toBeGreaterThan(0);
			}
		}
	},
);

test("the games with steals have stolen objectives, barons among them", () => {
	const steals = stealGames.flatMap((games) => games().flatMap(stealsOf));
	expect(steals.length).toBeGreaterThan(0);
	expect(steals.filter(({ kind }) => kind === "baron").length).toBeGreaterThan(
		0,
	);
});
