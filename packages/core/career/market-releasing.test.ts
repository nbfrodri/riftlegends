import { type ManagerProfile, money } from "@rift-legends/contracts";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { min } from "../math/int";
import {
	careerOf,
	change,
	contractIn,
	limitsOf,
	type MarketGame,
	marketOf,
	sign,
} from "./market.fixtures";
import { completeSquads } from "./market-ai";
import { seasonWindows, windowsOf } from "./market-calendar";
import { MAX_GROUPS, partings, releaseFewest } from "./market-partings";
import { squadsOf } from "./market-squads";
import { realMarket } from "./market-years.fixtures";

// How much a club with many substitutes looks for whom to release (plan 52,
// K2; #1763). It is counted, never timed: with 15 of them there are 32,767
// groups, and trying to sign someone after each one would look like a hang.

const CLUB = "Gen.G";
/** Stops a search that has run away, long before it ends. */
const RUNAWAY = 100;
/** The attempts to sign someone. A spy would keep the career of each one. */
const { attempts } = vi.hoisted(() => ({ attempts: { count: 0 } }));
vi.mock(import("./market-shortlist"), async (original) => {
	const real = await original();
	return {
		...real,
		shortlist: (...args) => {
			if (args[2].team === "Gen.G") attempts.count += 1;
			if (attempts.count > RUNAWAY) throw new Error("the search ran away");
			return real.shortlist(...args);
		},
	};
});
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = realMarket(7);
	opened = game.session();
});
beforeEach(() => {
	game.restore(opened);
	attempts.count = 0;
});

const sparesOf = () => squadsOf(marketOf(game)).sparesOf(CLUB);
const starterOf = (role: "top" | "mid") => {
	const starter = squadsOf(marketOf(game)).clubs.get(CLUB)?.starters.get(role);
	if (!starter) throw new Error(`${CLUB} has no ${role}`);
	return starter.id;
};

/** Gen.G without a top and with `count` substitutes on `salary` each. */
function crowd(count: number, salary: number, profile: ManagerProfile) {
	const top = starterOf("top");
	const club = squadsOf(marketOf(game)).clubs.get(CLUB);
	game.move({ type: "contract.released", player: top, team: CLUB });
	const missing = count - sparesOf().length;
	const newcomers = [...squadsOf(marketOf(game)).clubs.values()]
		.filter(({ team }) => team !== CLUB)
		.flatMap(({ team, starters }) =>
			[...starters.values()]
				.filter(
					({ role, level }) =>
						role !== "top" && level < (club?.starters.get(role)?.level ?? 0),
				)
				.map(({ id }) => ({ player: id, from: team })),
		)
		.slice(0, missing);
	game.move(
		...newcomers.map((move) => ({
			type: "market.transferred",
			...move,
			to: CLUB,
			fee: 0,
		})),
	);
	const spares = sparesOf().map(({ id }) => id);
	expect(spares).toHaveLength(count);
	for (const id of spares) sign(game, id, { salary });
	change(game, {
		managers: careerOf(game).managers.map((manager) =>
			manager.team === CLUB ? { ...manager, profile } : manager,
		),
	});
	return spares;
}

/** Leaves Gen.G these amounts to commit. */
function leave(transfers: number, wages: number) {
	const { finances } = careerOf(game);
	const club = finances?.clubs.get(CLUB);
	if (!finances || !club) throw new Error("no finances");
	const { transferBudget } = club.budget;
	const value =
		transferBudget.value + transfers - limitsOf(game, CLUB).transfers;
	const budget = {
		...club.budget,
		transferBudget: { ...transferBudget, value: money.parse(value) },
	};
	const clubs = new Map(finances.clubs).set(CLUB, { ...club, budget });
	change(game, { finances: { ...finances, clubs } });
	const mid = starterOf("mid");
	const left = limitsOf(game, CLUB);
	const room = min(left.wages, left.leagueWages ?? left.wages);
	const salary = (contractIn(game, mid)?.salary ?? 0) + room - wages;
	sign(game, mid, { salary });
}

/** The last day Gen.G can sign, and whom it releases. */
function complete() {
	const { season } = marketOf(game);
	const windows = seasonWindows(season);
	const day = windowsOf(windows, season, CLUB)[0]?.closeDay ?? 0;
	const { facts } = completeSquads(careerOf(game), {
		windows,
		day,
		until: day + 1,
	});
	return facts
		.filter(({ type, team }) => type === "contract.released" && team === CLUB)
		.map(({ player }) => player);
}

/** One pass within the import slots and one beyond, each with its neutral twin. */
const PASSES = 4;

describe.each([9, 15])("a club with %i substitutes and no top", (count) => {
	it.each(["steady", "saver"] as const)(
		"tries few groups if nobody can be signed (%s)",
		(profile) => {
			crowd(count, 60_000, profile);
			// The wages of a few would do, but there is no money left for a fee.
			leave(300_000, -200_000);
			expect(complete()).toEqual([]);
			expect(attempts.count).toBeLessThanOrEqual(PASSES * 2);
		},
	);

	it.each(["steady", "saver"] as const)(
		"finds the only one who makes room, however dear (%s)",
		(profile) => {
			const dear = crowd(count, 60_000, profile).at(-1) ?? "";
			sign(game, dear, { salary: 2_000_000 });
			// It could not pay everyone to go: letting all of them leave proves nothing.
			leave(2_100_000, -1_500_000);
			expect(complete()).toEqual([dear]);
			expect(attempts.count).toBeLessThanOrEqual(PASSES * 2);
		},
	);

	/** Looks for whom to release when only the `last` of the order, all, do. */
	function search(last: number) {
		crowd(count, 60_000, "steady");
		leave(5_000_000, 0);
		const state = marketOf(game);
		let tried = 0;
		const needs = [{ wages: 0, transfers: 0 }];
		const order = partings(state, CLUB);
		const wanted = last ? order.slice(-last).map(({ player }) => player) : null;
		const found = releaseFewest(state, CLUB, order, needs, (gone) => {
			tried += 1;
			if (tried > RUNAWAY) throw new Error("the search ran away");
			const left = gone.facts.map(({ player }) => player);
			return wanted?.every((player) => left.includes(player)) ? gone : null;
		});
		const gone = found?.facts
			.filter(({ type }) => type === "contract.released")
			.map(({ player }) => player);
		return { gone, tried, wanted };
	}

	it("gives up after a few groups when the talks fail with all of them", () => {
		const { gone, tried } = search(0);
		expect(gone).toBeUndefined();
		expect(tried).toBeLessThanOrEqual(MAX_GROUPS + count);
	});

	it("past the limit, still releases nobody who is not needed", () => {
		// No group within the limit has the last four.
		const { gone, tried, wanted } = search(4);
		expect(gone).toEqual(wanted);
		expect(tried).toBeGreaterThan(MAX_GROUPS);
		expect(tried).toBeLessThanOrEqual(MAX_GROUPS + 2 * count);
	});
});
