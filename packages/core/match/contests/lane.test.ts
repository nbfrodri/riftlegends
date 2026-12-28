import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import plays from "../../content/real/pro-plays.json";
import { int } from "../../rng/helpers";
import { CONTEST_IDS, SCOPES } from "../../rng/scopes";
import { deriveSeed } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { lazy } from "../../test/lazy";
import { type ChampionKind, killFactor } from "../champion-kind";
import { matchSetup } from "../fixtures/setup";
import { SPANS, TODAY } from "../schedule";
import { createMatch, type MatchState } from "../state";
import { LANE_CONTESTS, laneContests } from "./lane";

const base = lazy(() => ({ ...createMatch(matchSetup()), minute: 3 }));
const SEEDS = 4800;

/** Both sides with `kind` in every role, so the winner does not matter. */
function withKind(kind: ChampionKind | null): MatchState {
	const state = base();
	const kinds = Object.fromEntries(ROLES.map((r) => [r, kind])) as Record<
		Role,
		ChampionKind | null
	>;
	return {
		...state,
		context: {
			...state.context,
			blue: { ...state.context.blue, kinds },
			red: { ...state.context.red, kinds },
		},
	};
}

/** The minutes from 2:00 to 14:00, each with its own chance of a kill (#1301). */
const MINUTES = 12;

/** Plays a lane contest over many seeds, in each minute alike: the share of won lanes with a kill. */
function killRate(state: MatchState, id: number) {
	const contest = LANE_CONTESTS.find((c) => c.id === id);
	let kills = 0;
	let next = 0;
	for (let seed = 0; seed < SEEDS; seed++) {
		const minute = 3 + (seed % MINUTES);
		const rng = createRng(deriveSeed(seed, SCOPES.match, 1, 3, id));
		const events = contest?.resolve({ ...state, minute }, rng, 30) ?? [];
		kills += events[0]?.kills.length ?? 0;
		next += int(rng, 0, 9999);
	}
	return { rate: (kills / SEEDS) * 100, next };
}

describe("R1 · a won lane ends in a kill as often as the winner's kind scores (#326)", () => {
	// Every lane is won once in each of the four spans, so a champion that
	// scores like its role kills in a won lane as often as the pros' lane
	// kills over four (#540).
	const games = Object.values(plays.games).reduce((sum, n) => sum + n, 0);
	const pro = plays.laneKills.map(
		(kills) => (kills / games / SPANS.length) * 100,
	) as [number, number, number];
	const neutral = lazy(() => killRate(withKind(null), 1));

	it.each([
		["top", 1, 0],
		["mid", 2, 1],
		["bot", 3, 2],
	] as const)(
		"a won %s lane ends in a kill as often as the pros' (#540)",
		(_, id, lane) => {
			const { rate } = killRate(withKind(null), id);
			expect(rate).toBeGreaterThan(pro[lane] * 0.8);
			expect(rate).toBeLessThan(pro[lane] * 1.2);
		},
	);

	it("a tank top kills less in lane and an assassin more, by the pro kill factor", () => {
		const tank = killRate(withKind("tank"), 1).rate;
		const assassin = killRate(withKind("assassin"), 1).rate;
		expect(tank).toBeLessThan(neutral().rate);
		expect(assassin).toBeGreaterThan(neutral().rate);
		expect(tank).toBeCloseTo((pro[0] * killFactor("top", "tank")) / 1000, -0.5);
	});

	it("the mid lane follows its kind too; the bot lane, a pair, does not", () => {
		expect(killRate(withKind("tank"), 2).rate).toBeLessThan(
			killRate(withKind(null), 2).rate,
		);
		expect(killRate(withKind("tank"), 3).rate).toBe(
			killRate(withKind(null), 3).rate,
		);
	});

	it("draws the same rolls whatever the kind", () => {
		expect(killRate(withKind("tank"), 1).next).toBe(neutral().next);
	});
});

/** Every role of `side` down until second 9,999, the rest up. */
function withDown(state: MatchState, down: Record<Side, readonly Role[]>) {
	const players = (side: Side) =>
		Object.fromEntries(
			ROLES.map((role) => [
				role,
				down[side].includes(role)
					? { ...state[side].players[role], respawnAt: 9999 }
					: state[side].players[role],
			]),
		) as MatchState[Side]["players"];
	return {
		...state,
		blue: { ...state.blue, players: players("blue") },
		red: { ...state.red, players: players("red") },
	};
}

/**
 * The victims of the bot lane, by role, over `seeds`: the bot lane contest and
 * the ganks that land in the bot lane, at minute 3.
 */
function botVictims(state: MatchState, seeds: Iterable<number>) {
	const roleOf = new Map(
		(["blue", "red"] as const).flatMap((side) =>
			ROLES.map(
				(role) => [state.context[side].players[role], { side, role }] as const,
			),
		),
	);
	const victims: { side: Side; role: Role; winner: Side; contest: number }[] =
		[];
	for (const id of [CONTEST_IDS.laneBot, CONTEST_IDS.gank]) {
		const contest = LANE_CONTESTS.find((c) => c.id === id);
		for (const seed of seeds) {
			const rng = createRng(deriveSeed(seed, SCOPES.match, 1, 3, id));
			const game = { ...state, context: { ...state.context, seed } };
			for (const event of contest?.resolve(game, rng, 30) ?? []) {
				if (event.zone !== "lane-bot") continue;
				for (const { victim } of event.kills) {
					const of = roleOf.get(victim);
					if (of) victims.push({ ...of, winner: event.side, contest: id });
				}
			}
		}
	}
	return victims;
}

describe("#410 · bot-lane victims by role, not always the ADC", () => {
	const range = (count: number) => Array.from({ length: count }, (_, i) => i);

	it("property: a bot-lane kill takes the loser's ADC or support, one who is up (#1567)", async () => {
		const down = fc.subarray([...ROLES]);
		await fc.assert(
			fc.property(fc.nat(), down, down, (seed, blue, red) => {
				const state = withDown(base(), { blue, red });
				for (const victim of botVictims(state, [seed])) {
					expect(victim.side).not.toBe(victim.winner);
					expect(["bot", "support"]).toContain(victim.role);
					expect({ blue, red }[victim.side]).not.toContain(victim.role);
				}
			}),
			{ numRuns: 400 },
		);
	});

	it("the support dies in 53 % of bot-lane kills, as in the pros' lane phase (4,000 seeds)", () => {
		const victims = botVictims(base(), range(SEEDS)).filter(
			(v) => v.contest === CONTEST_IDS.laneBot,
		);
		const support = victims.filter((v) => v.role === "support").length;
		expect(victims.length).toBeGreaterThan(500);
		// Pro deaths before 14:00 of the ADC and the support: 2,271 and 2,589.
		expect((support / victims.length) * 100).toBeGreaterThan(49);
		expect((support / victims.length) * 100).toBeLessThan(57.5);
	});

	it("with the ADC down, the support still dies in lane", () => {
		const down = { blue: ["bot"], red: ["bot"] } as const;
		const victims = botVictims(withDown(base(), down), range(400));
		expect(victims.length).toBeGreaterThan(0);
		expect(victims.every((v) => v.role === "support")).toBe(true);
	});
});

describe("#1567 · first victims", () => {
	it("neither lane nor gank kills take a jungler (4,000 seeds)", () => {
		const roleOf = new Map(
			(["blue", "red"] as const).flatMap((side) =>
				ROLES.map(
					(role) => [state().context[side].players[role], role] as const,
				),
			),
		);
		const died = new Map<number, Role[]>();
		// The calendar of before E1 draws the lane per seed; E1's sets it per
		// game and minute, so one state would gank a single lane (#1395).
		for (const contest of laneContests(TODAY))
			for (let seed = 0; seed < SEEDS; seed++) {
				const rng = createRng(deriveSeed(seed, SCOPES.match, 1, 4, contest.id));
				for (const event of contest.resolve(state(), rng, 30))
					for (const { victim } of event.kills) {
						const role = roleOf.get(victim);
						if (role)
							died.set(contest.id, [...(died.get(contest.id) ?? []), role]);
					}
			}
		const ganked = died.get(CONTEST_IDS.gank) ?? [];
		const jungle = ganked.filter((role) => role === "jungle").length;
		expect(ganked.length).toBeGreaterThan(1000);
		expect(jungle).toBe(0);
		for (const id of [
			CONTEST_IDS.laneTop,
			CONTEST_IDS.laneMid,
			CONTEST_IDS.laneBot,
		])
			expect(died.get(id)).not.toContain("jungle");
	});
});

const state = lazy(() => ({ ...base(), minute: 4 }));
