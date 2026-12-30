import {
	type ClubDecision,
	type ManagerProfile,
	money,
	type PlayerContract,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { idiv, max } from "../math/int";
import type { Fact } from "./career.fixtures";
import {
	careerOf,
	change,
	contractIn,
	enrich,
	lastDay,
	limitsOf,
	type MarketGame,
	marketCareer,
	marketOf,
	negotiationOf,
	offerBy,
	setLevels,
	sign,
	spend,
	teamOf,
} from "./market.fixtures";
import { completeSquads, offersOf } from "./market-ai";
import { clubFinances } from "./market-budget";
import { seasonWindows } from "./market-calendar";
import * as comparison from "./market-comparison";
import { partings, trimSquad } from "./market-partings";
import { playMarket } from "./market-rounds";
import { openDay } from "./market-shortlist";
import { squadsOf, vacanciesOf } from "./market-squads";

// The AI clubs' market in a league of four (plan 17, M1 and W5; plan 52, F3 and
// F4; #1619, #1742). Its window closes on day 4, its only round after the
// season opens, and each club has two tops and one of everything else.

const CLUBS = ["shoal", "breakwater", "sunspoke"];
const AFTER_CLOSE = 5;
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = marketCareer();
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const release = (...ids: string[]) =>
	game.move(
		...ids.map((player) => ({
			type: "contract.released",
			player,
			team: player.slice(0, player.indexOf("-")),
		})),
	);
/** The market until its window has closed, and what it told. */
function market(): readonly Fact[] {
	const { career, facts } = playMarket(careerOf(game), AFTER_CLOSE);
	change(game, career);
	return facts;
}
const deals = (facts: readonly Fact[]) =>
	facts.filter(({ type }) => type === "market.transferred");
const short = () =>
	[...squadsOf(marketOf(game)).clubs.values()]
		.filter((squad) => vacanciesOf(squad).length)
		.map(({ team }) => team);

describe("a club that lacks a position (M1, W5)", () => {
	it("signs the best free agent it can, and says why", () => {
		release("shoal-top", "shoal-sub", "breakwater-sub");
		const facts = market();
		expect(deals(facts)).toMatchObject([{ from: null, to: "shoal", fee: 0 }]);
		const signed = String(deals(facts)[0]?.player);
		// 77 for Breakwater's against 72 for either of its own.
		expect(signed).toBe("breakwater-sub");
		expect(teamOf(game, signed)).toBe("shoal");
		expect(contractIn(game, signed)).toBeDefined();
		expect(facts[0]).toMatchObject({
			type: "market.offerMade",
			from: "shoal",
			decision: { points: expect.objectContaining({ need: 30 }) },
		});
		// And why he said yes.
		expect(facts[1]).toMatchObject({
			type: "market.offerAnswered",
			by: "player",
			answer: "accept",
			components: expect.any(Array),
		});
	});

	it("buys someone's substitute when nobody is free", () => {
		release("shoal-top", "shoal-sub");
		for (const id of ["shoal-top", "shoal-sub"])
			game.move({
				type: "market.transferred",
				player: id,
				from: null,
				to: "sunspoke",
				fee: 0,
			});
		expect(short()).toEqual(["shoal"]);
		const [deal] = deals(market());
		expect(deal).toMatchObject({ to: "shoal" });
		expect(deal?.from).not.toBeNull();
		expect(short()).toEqual([]);
	});

	it("does not tell the refusals of business the user has no part in", () => {
		release("shoal-top", "shoal-sub", "breakwater-sub");
		const facts = market();
		const made = facts.filter(({ type }) => type === "market.offerMade");
		expect(made).toHaveLength(deals(facts).length);
		expect(careerOf(game).market.negotiations).toEqual([]);
	});
});

it("M1: a league without gaps signs nobody", () => {
	// A weak support is no reason either while nobody better can come.
	expect(deals(market())).toEqual([]);
	expect(short()).toEqual([]);
});

it("a free agent also chooses between the user and an AI club", () => {
	release("shoal-top", "shoal-sub", "breakwater-sub");
	for (const role of ["mid", "bot", "support"])
		sign(game, `forge-${role}`, { salary: 20_000 });
	const offer = { player: "breakwater-sub", fee: 0, years: 2 };
	game.send("market.offer", { ...offer, salary: 900_000 });
	expect(negotiationOf(game, "breakwater-sub")?.status).toBe("interested");
	const facts = market();
	const answers = facts.filter(
		({ type, offerId }) =>
			type === "market.offerAnswered" &&
			String(offerId).endsWith("breakwater-sub"),
	);
	// The user sees the rival's offer from its first word to its last.
	expect(answers.some(({ offerId }) => String(offerId).includes("shoal"))).toBe(
		true,
	);
	expect(teamOf(game, "breakwater-sub")).toBe("forge");
	expect(short()).toEqual([]);
});

it("nobody offers for the user's players on a day they cannot answer", () => {
	const facts = market();
	expect(facts.filter(({ to }) => to === "forge")).toEqual([]);
	expect(teamOf(game, "forge-sub")).toBe("forge");
});

/** Shoal with two spare tops, on these salaries. */
function twoSpares(sub: number, other: number) {
	game.move({
		type: "market.transferred",
		player: "breakwater-sub",
		from: "breakwater",
		to: "shoal",
		fee: 0,
	});
	sign(game, "shoal-sub", { salary: sub });
	sign(game, "breakwater-sub", { salary: other });
}
/** Leaves Shoal `amount` for transfers. */
function leaveForTransfers(amount: number) {
	const { finances } = careerOf(game);
	const club = finances?.clubs.get("shoal");
	if (!finances || !club) throw new Error("no finances");
	const { transferBudget } = club.budget;
	const value =
		transferBudget.value + amount - limitsOf(game, "shoal").transfers;
	const budget = {
		...club.budget,
		transferBudget: { ...transferBudget, value: money.parse(value) },
	};
	const clubs = new Map(finances.clubs).set("shoal", { ...club, budget });
	change(game, { finances: { ...finances, clubs } });
}
const managedBy = (profile: ManagerProfile) =>
	change(game, {
		managers: careerOf(game).managers.map((manager) =>
			manager.team === "shoal" ? { ...manager, profile } : manager,
		),
	});
/** Who is released, and the profile that is told to have decided it. */
const whoAndWhy = (facts: readonly Fact[]) =>
	facts
		.filter(({ type }) => type === "contract.released")
		.map(({ player, decision }) => [
			player,
			(decision as ClubDecision).profile?.profile,
		]);

describe("a club that cannot pay for the position it lacks (plan 52, K2; #1882, #1883)", () => {
	/** Shoal without a support, with two tops to spare and `room` for wages. */
	function broke(room = limitsOf(game, "shoal").wages) {
		release("shoal-support");
		game.move({
			type: "market.transferred",
			player: "breakwater-sub",
			from: "breakwater",
			to: "shoal",
			fee: 0,
		});
		sign(game, "shoal-sub", { salary: 400_000 });
		const spare = limitsOf(game, "shoal").wages - room;
		if (spare > 0) spend(game, "shoal", spare);
	}

	it("releases a substitute on its last day, never a starter, and signs", () => {
		broke(1_000);
		const facts = market();
		const released = facts.filter(({ type }) => type === "contract.released");
		expect(released).toMatchObject([
			{
				team: "shoal",
				player: "shoal-sub",
				decision: { points: { need: 30, cost: expect.any(Number) } },
			},
		]);
		expect(deals(facts)).toContainEqual(
			expect.objectContaining({ to: "shoal" }),
		);
		expect(short()).toEqual([]);
	});

	it("releases nobody if that would not fill it", () => {
		broke(1_000);
		// With nothing for transfers it cannot pay what it owes him.
		sign(game, "shoal-sub", { salary: 90_000_000 });
		const facts = market();
		expect(facts.filter(({ type }) => type === "contract.released")).toEqual(
			[],
		);
		expect(teamOf(game, "shoal-sub")).toBe("shoal");
	});

	it("releases nobody when it can pay", () => {
		broke();
		const facts = market();
		expect(facts.filter(({ type }) => type === "contract.released")).toEqual(
			[],
		);
		expect(short()).toEqual([]);
	});

	it("of two substitutes, lets go the one its manager misses least", () => {
		const first = (profile: ManagerProfile) => {
			game.restore(opened);
			broke();
			change(game, {
				managers: careerOf(game).managers.map((manager) =>
					manager.team === "shoal" ? { ...manager, profile } : manager,
				),
			});
			// The weaker one, 72 against 77, is owed a sixth of the budget.
			const budget = clubFinances(marketOf(game), "shoal")?.transferBudget;
			sign(game, "breakwater-sub", { salary: 20_000 });
			sign(game, "shoal-sub", { salary: idiv(budget ?? 0, 6) });
			return partings(marketOf(game), "shoal").map(({ player }) => player);
		};
		expect(first("winNow")).toEqual(["shoal-sub", "breakwater-sub"]);
		expect(first("saver")).toEqual(["breakwater-sub", "shoal-sub"]);
	});

	it("releases the fewest that make room, not whoever goes first (#1763)", () => {
		release("shoal-support");
		twoSpares(100_000, 400_000);
		leaveForTransfers(1_000_000);
		managedBy("steady");
		// Only the dear one leaves room for a support, who costs 20,000 or more.
		const { wages } = limitsOf(game, "shoal");
		spend(game, "shoal", wages + 300_000);
		setLevels(game, (id) =>
			id === "breakwater-sub" ? 65 : id === "shoal-sub" ? 60 : null,
		);
		expect(partings(marketOf(game), "shoal")[0]?.player).toBe("shoal-sub");
		const { facts } = completeSquads(careerOf(game), lastDay(game));
		expect(whoAndWhy(facts as readonly Fact[]).map(([id]) => id)).toEqual([
			"breakwater-sub",
		]);
	});

	it("names no profile if a neutral manager would end up releasing him too", () => {
		release("shoal-support");
		twoSpares(100_000, 400_000);
		leaveForTransfers(1_000_000);
		// Only the dear one leaves room for a support, who costs 20,000 or more.
		const { wages } = limitsOf(game, "shoal");
		spend(game, "shoal", wages + 300_000);
		// Win now lets the dear one go first; a neutral manager, the cheap one,
		// which is not enough, and then the dear one.
		setLevels(game, (id) =>
			id === "breakwater-sub" ? 65 : id === "shoal-sub" ? 72 : null,
		);
		const order = (profile: ManagerProfile) => {
			managedBy(profile);
			return partings(marketOf(game), "shoal").map(({ player }) => player);
		};
		expect(order("steady")).toEqual(["shoal-sub", "breakwater-sub"]);
		expect(order("winNow")).toEqual(["breakwater-sub", "shoal-sub"]);
		const { facts } = completeSquads(careerOf(game), lastDay(game));
		expect(whoAndWhy(facts as readonly Fact[])).toEqual([
			["breakwater-sub", undefined],
		]);
	});

	it("puts its spare players up for sale after a round without signing", () => {
		broke(1_000);
		// Nobody else could sign him today, and the window closes later.
		const { career, facts } = offersOf(careerOf(game), {
			windows: seasonWindows(marketOf(game).season),
			day: 4,
			until: AFTER_CLOSE,
		});
		change(game, career);
		const listed = facts.filter(({ type }) => type === "market.listed");
		expect(listed.length).toBeGreaterThan(0);
		for (const { player, decision } of listed) {
			// It has a position to fill.
			expect(decision).toEqual({ points: { need: 30 } });
			expect(player).toMatch(/-sub$/);
			expect(teamOf(game, String(player))).toBe("shoal");
		}
		expect(careerOf(game).market.listed).toEqual(
			listed.map(({ player }) => player),
		);
	});
});

describe("a club over its limits (plan 52, K2; plan 30, P6; #1763)", () => {
	const released = (facts: readonly Fact[]) =>
		facts
			.filter(({ type }) => type === "contract.released")
			.map(({ player }) => player);

	it("releases substitutes until it fits, never a starter", () => {
		sign(game, "shoal-sub", { salary: 400_000 });
		spend(game, "shoal", limitsOf(game, "shoal").wages + 100_000);
		const facts = market();
		expect(released(facts)).toEqual(["shoal-sub"]);
		expect(limitsOf(game, "shoal").wages).toBeGreaterThanOrEqual(0);
	});

	/** Shoal with two spare tops, over its wages by 300,000 $. */
	function overBy300(cheap: number, dear: number) {
		twoSpares(cheap, dear);
		spend(game, "shoal", limitsOf(game, "shoal").wages + 300_000);
		leaveForTransfers(400_000);
	}

	it("releases the fewest it can pay, not the first that misses the mark", () => {
		overBy300(100_000, 400_000);
		expect(
			partings(marketOf(game), "shoal").map(({ player }) => player)[0],
		).toBe("shoal-sub");
		expect(released(market())).toEqual(["breakwater-sub"]);
		expect(limitsOf(game, "shoal").wages).toBeGreaterThanOrEqual(0);
	});

	it("releases two when neither is enough alone", () => {
		overBy300(150_000, 200_000);
		expect(released(market()).sort()).toEqual(["breakwater-sub", "shoal-sub"]);
	});

	it("names its manager's profile only if another would let go someone else", () => {
		const tells = (
			profile: ManagerProfile,
			salaries: readonly [number, number],
		) => {
			game.restore(opened);
			overBy300(...salaries);
			managedBy(profile);
			return whoAndWhy(market());
		};
		// He is the only one who is enough, whoever decides.
		expect(tells("winNow", [100_000, 400_000])).toEqual([
			["breakwater-sub", undefined],
		]);
		// Either is: a neutral manager minds more what the weaker one is owed.
		expect(tells("winNow", [365_000, 300_000])).toEqual([
			["shoal-sub", "winNow"],
		]);
	});

	it("also names the profile that weighed against who goes, if it decided", () => {
		overBy300(400_000, 300_000);
		// Far weaker, a neutral manager would let him go whatever he is owed.
		setLevels(game, (id) => (id === "shoal-sub" ? 65 : null));
		const tells = (profile: ManagerProfile) => {
			managedBy(profile);
			const { career, facts } = trimSquad(marketOf(game), "shoal");
			expect(career).not.toBe(careerOf(game));
			return whoAndWhy(facts as readonly Fact[]);
		};
		expect(tells("steady")).toEqual([["shoal-sub", undefined]]);
		expect(tells("saver")).toEqual([["breakwater-sub", "saver"]]);
	});

	it("releases nobody if that is not enough, nor signs anyone", () => {
		spend(game, "shoal", limitsOf(game, "shoal").wages + 90_000_000);
		const facts = market();
		expect(released(facts)).toEqual([]);
		expect(deals(facts)).toEqual([]);
	});
});

it("M2, F3: whoever goes, every club ends full and within its limits", async () => {
	const tops = CLUBS.flatMap((club) => [`${club}-top`, `${club}-sub`]);
	const dearest = [...tops, "forge-top", "forge-sub"]
		.map((id) => contractIn(game, id)?.salary ?? 0)
		.reduce(max);
	await fc.assert(
		fc.property(
			fc.subarray(tops),
			fc.constantFrom(...CLUBS),
			fc.integer({ min: 0, max: 3_000_000 }),
			(gone, rich, salary) => {
				game.restore(opened);
				release(...gone);
				// One club has less room than the others.
				sign(game, `${rich}-mid`, {
					salary: (contractIn(game, `${rich}-mid`)?.salary ?? 0) + salary,
				});
				// Only a club that could not pay every top may pass its wages, as its
				// last resort.
				const room = limitsOf(game, rich).wages;
				const facts = market();
				expect(short()).toEqual([]);
				for (const club of CLUBS) {
					const { transfers, wages, rosterSpots } = limitsOf(game, club);
					const left = [
						transfers,
						rosterSpots,
						club === rich && room < dearest ? 0 : wages,
					];
					expect([club, left.every((n) => n >= 0)]).toEqual([club, true]);
				}
				const moved = deals(facts).map(({ player }) => player);
				expect(new Set(moved).size).toBe(moved.length);
			},
		),
		{ numRuns: 100 },
	);
});

describe("on the last day to fill a vacancy", () => {
	const complete = () => {
		const done = completeSquads(careerOf(game), lastDay(game));
		change(game, done.career);
		return done.facts;
	};
	beforeEach(() => {
		enrich(game, "shoal");
		release("shoal-top", "shoal-sub");
	});

	it("goes on from what the player asked for another day", () => {
		const { market } = careerOf(game);
		const tops = ["shoal", "breakwater", "sunspoke"].flatMap((team) => [
			`${team}-top`,
			`${team}-sub`,
		]);
		// Nobody else can move this season.
		const joined = Object.fromEntries(
			tops.filter((id) => id !== "breakwater-sub").map((id) => [id, 2026]),
		);
		change(game, { market: { ...market, joined } });
		sign(game, "breakwater-sub", { buyout: 1_000 });
		const player = "breakwater-sub" as PlayerContract["player"];
		const terms = { player, fee: 1_000, salary: 75_000, years: 2 };
		for (const _ of [1, 2]) offerBy(game, { from: "shoal", ...terms });
		// One round is left: the club pays what he asks, and no more.
		const talks = negotiationOf(game, player, "shoal");
		expect(talks).toMatchObject({ status: "open", round: 2 });
		complete();
		expect(teamOf(game, player)).toBe("shoal");
		expect(contractIn(game, player)?.salary).toBe(talks?.asks?.amount);
	});

	it("waits no longer for the user, nor keeps the money for them", () => {
		const { transfers } = limitsOf(game, "shoal");
		sign(game, "forge-sub", { buyout: transfers + 1 });
		for (const id of ["shoal-top", "shoal-sub"])
			game.move({
				type: "market.transferred",
				player: id,
				from: null,
				to: "nightjar",
				fee: 0,
			});
		offerBy(game, {
			from: "shoal",
			player: "forge-sub" as PlayerContract["player"],
			fee: transfers,
			salary: 900_000,
			years: 2,
		});
		expect(negotiationOf(game, "forge-sub", "shoal")?.status).toBe("received");
		// The day before it still waits, though the offer holds all its money.
		const early = { ...lastDay(game), day: 1, until: 2 };
		expect(completeSquads(careerOf(game), early).facts).toEqual([]);
		expect(complete()[0]).toMatchObject({ by: "club", answer: "expired" });
		expect(negotiationOf(game, "forge-sub", "shoal")).toBeUndefined();
		expect(short()).toEqual([]);
	});
});

it("V2: omits a positive profile when Steady signs the same player", () => {
	release("shoal-top", "shoal-sub", "breakwater-sub");
	setLevels(game, (id) => (id.startsWith("shoal-") ? 65 : null));
	managedBy("winNow");
	const run = () => playMarket(careerOf(game), AFTER_CLOSE).facts;
	const after = run();
	managedBy("steady");
	expect(deals(run())).toMatchObject([{ player: "breakwater-sub" }]);
	managedBy("winNow");
	const spy = vi.spyOn(comparison, "clubTurn");
	try {
		spy.mockImplementation((career, day, club, play) =>
			play(career, day, club),
		);
		const before = run();
		expect(deals(before)).toMatchObject([{ player: "breakwater-sub" }]);
		expect(JSON.stringify(deals(after))).toBe(JSON.stringify(deals(before)));
		const original = before[0]?.decision as ClubDecision | undefined;
		expect(original?.profile?.points).toBeGreaterThan(0);
		expect(after[0]?.decision).toEqual({ points: original?.points });
	} finally {
		spy.mockRestore();
	}
});

it.each<[ManagerProfile, number, number]>([
	["steady", 0, 1],
	// Its weights can cancel out in the one it signs, and not in the others.
	["winNow", 0, 2],
	["saver", -4, 2],
	["winNow", 3, 2],
])("V2: %s with %i points plays %i turns", (profile, points, count) => {
	managedBy(profile);
	const day = openDay(marketOf(game), lastDay(game), "vacancy");
	const start = careerOf(game);
	const offer = (player: string) => ({
		type: "market.offerMade",
		from: "shoal",
		player,
		decision: { points: { need: 30 }, profile: { profile, points } },
	});
	const signed = (player: string) => ({
		type: "market.transferred",
		to: "shoal",
		player,
	});
	let calls = 0;
	const result = comparison.clubTurn(start, day, "shoal", (career) => {
		calls++;
		const manager = career.managers.find(({ team }) => team === "shoal");
		const facts =
			manager?.profile === "steady"
				? [offer("a"), signed("a")]
				: [offer("b"), offer("a"), signed("b"), signed("a")];
		return { career, facts };
	});
	expect(calls).toBe(count);
	if (count === 2) {
		expect(result.facts[0]?.decision).toMatchObject({ profile: { profile } });
		expect(result.facts[1]?.decision).toEqual({ points: { need: 30 } });
	}
});

it("V2: names the style that ruled out the others, though it adds nothing to him", () => {
	managedBy("winNow");
	const day = openDay(marketOf(game), lastDay(game), "vacancy");
	const turn = (rival: string) =>
		comparison.clubTurn(careerOf(game), day, "shoal", (career) => {
			const manager = career.managers.find(({ team }) => team === "shoal");
			const player = manager?.profile === "steady" ? rival : "b";
			const terms = { player, decision: { points: { need: 30 } } };
			const facts = [
				{ type: "market.offerMade", from: "shoal", ...terms },
				{ type: "market.transferred", to: "shoal", player },
			];
			return { career, facts };
		}).facts[0]?.decision;
	expect(turn("a")).toEqual({
		points: { need: 30 },
		profile: { profile: "winNow", points: 0 },
	});
	expect(turn("b")).toEqual({ points: { need: 30 } });
});
