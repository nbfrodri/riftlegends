import { playerContract, staffContract } from "@rift-legends/contracts";
import fc from "fast-check";
import { expect, it } from "vitest";
import { max, min } from "../math/int";
import {
	type ClubFinances,
	cancelOffer,
	countingCap,
	limitsLeft,
	type MarketOffer,
	releaseContract,
	reserveOffer,
	sellContract,
	settleOffer,
} from "./limits";

const SEASON = 2027;
const players = playerContract(1);
const staff = staffContract(1);

function contract(player: string, salary: number, untilSeason = SEASON) {
	const terms = { player, salary, untilSeason, estimated: [] };
	return players.parse(terms);
}

function coach(salary: number, untilSeason = SEASON, id = "coach") {
	const terms = { staff: id, salary, untilSeason, estimated: [] };
	return staff.parse(terms);
}

/** "mid" plays and "@mid" is the same person hired as staff. */
const signed = (name: string, salary: number, untilSeason = SEASON) =>
	name.startsWith("@")
		? coach(salary, untilSeason, name.slice(1))
		: contract(name, salary, untilSeason);
/** His contract names him; its terms do not matter. */
const person = (name: string) => signed(name, 0);

function club(changes: Partial<ClubFinances> = {}): ClubFinances {
	return {
		season: SEASON,
		rules: { minimumSalary: 20, maxRosterSize: 4 },
		transferBudget: 1000,
		wageCap: 500,
		moves: [],
		contracts: [contract("mid", 200), coach(100)],
		academy: [],
		pending: [],
		...changes,
	};
}

const transfer = (
	fee: number,
	salary = 50,
	player = "new",
	kind: "transfer" | "buyout" = "transfer",
): MarketOffer => ({ kind, contract: contract(player, salary), fee });
const buyout = (fee: number, salary: number, name: string): MarketOffer => ({
	kind: "buyout",
	contract: signed(name, salary),
	fee,
});
const sign = (salary: number, player = "new"): MarketOffer => ({
	kind: "sign",
	contract: signed(player, salary),
});
const renew = (salary: number, player = "mid"): MarketOffer => ({
	kind: "renew",
	contract: signed(player, salary, SEASON + 1),
});

function settled(result: ReturnType<typeof settleOffer>) {
	if (!result.ok) throw new Error(`Refused: ${result.code}`);
	return result.club;
}

it("counts staff wages and only contracts in force", () => {
	const contracts = [
		contract("mid", 200),
		contract("old", 90, SEASON - 1),
		coach(100),
	];
	expect(limitsLeft(club({ contracts }))).toEqual({
		transfers: 1000,
		wages: 200,
		rosterSpots: 3,
	});
	expect(limitsLeft(club({ contracts: [coach(100, SEASON - 1)] })).wages).toBe(
		500,
	);
});

it.each(["transfer", "buyout"] as const)(
	"L1: a %s can spend exactly what is left and not a dollar more",
	(kind) => {
		const start = club({ moves: [{ kind, amount: 400 }] });
		const after = settled(settleOffer(start, transfer(600, 50, "new", kind)));
		expect(limitsLeft(after)).toEqual({
			transfers: 0,
			wages: 150,
			rosterSpots: 2,
		});
		expect(after.moves.at(-1)).toEqual({ kind, amount: 600 });
		expect(settleOffer(start, transfer(603, 50, "new", kind))).toEqual({
			ok: false,
			code: "over-budget",
			by: 3,
		});
	},
);

it("L2: a signing can fill the wage cap and not a dollar more", () => {
	const after = settled(settleOffer(club(), sign(200)));
	expect(limitsLeft(after).wages).toBe(0);
	expect(after.moves).toEqual([]);
	expect(settleOffer(club(), sign(207))).toEqual({
		ok: false,
		code: "over-wage-cap",
		by: 7,
	});
});

it("L2: a renewal replaces the player's wage and keeps his roster spot", () => {
	const full = club({ rules: { minimumSalary: 20, maxRosterSize: 1 } });
	expect(limitsLeft(settled(settleOffer(full, renew(400))))).toEqual({
		transfers: 1000,
		wages: 0,
		rosterSpots: 0,
	});
	expect(settleOffer(full, renew(401))).toMatchObject({
		code: "over-wage-cap",
		by: 1,
	});
});

it("L2, P6: over a lowered cap contracts stay and deals wait until wages fit", () => {
	const over = club({ wageCap: 250 });
	expect(limitsLeft(over).wages).toBe(-50);
	expect(settleOffer(over, sign(20))).toMatchObject({
		code: "over-wage-cap",
		by: 70,
	});
	// A pay cut that still leaves the sum above the cap is refused too.
	expect(settleOffer(over, renew(160))).toMatchObject({
		code: "over-wage-cap",
		by: 10,
	});
	expect(limitsLeft(settled(settleOffer(over, renew(150)))).wages).toBe(0);
	expect(limitsLeft(sellContract(over, person("mid"), 0)).wages).toBe(150);
});

it("L3: a wage below the league minimum or above its cap breaks a league rule", () => {
	const capped = club({
		rules: { minimumSalary: 20, salaryCap: 450, maxRosterSize: 4 },
		contracts: [],
	});
	expect(settleOffer(capped, sign(15))).toEqual({
		ok: false,
		code: "league-rule",
		rule: "minimumSalary",
		by: 5,
	});
	expect(settleOffer(capped, sign(452))).toEqual({
		ok: false,
		code: "league-rule",
		rule: "salaryCap",
		by: 2,
	});
	expect(settleOffer(capped, sign(20)).ok).toBe(true);
	expect(settleOffer(capped, sign(450)).ok).toBe(true);
	// Without a league cap only the club's own cap applies.
	expect(settleOffer(club({ contracts: [] }), sign(501))).toMatchObject({
		code: "over-wage-cap",
	});
});

it("P2: the league cap is hard even when the board allows more", () => {
	const capped = club({
		rules: { minimumSalary: 20, salaryCap: 400, maxRosterSize: 4 },
	});
	expect(limitsLeft(capped)).toMatchObject({ wages: 200, leagueWages: 100 });
	expect(settleOffer(capped, sign(100)).ok).toBe(true);
	expect(settleOffer(capped, sign(101))).toEqual({
		ok: false,
		code: "league-rule",
		rule: "salaryCap",
		by: 1,
	});
	expect(limitsLeft(club()).leagueWages).toBeUndefined();
});

it("plan 53 §4.4: the academy counts for the board's cap, not for the league's", () => {
	const rules = { minimumSalary: 20, salaryCap: 400, maxRosterSize: 2 };
	const academy = [
		contract("young", 60),
		contract("gone", 500, SEASON - 1),
		coach(40, SEASON, "academy-coach"),
	];
	const parent = club({ rules, academy });
	// The league leaves 100 and the board 500 - 300 - 100, the same.
	expect(limitsLeft(parent)).toEqual({
		transfers: 1000,
		wages: 100,
		leagueWages: 100,
		rosterSpots: 1,
	});
	expect(settleOffer(parent, sign(100)).ok).toBe(true);
	expect(settleOffer({ ...parent, wageCap: 499 }, sign(100))).toEqual({
		ok: false,
		code: "over-wage-cap",
		by: 1,
	});
	expect(settleOffer({ ...parent, wageCap: 600 }, sign(101))).toEqual({
		ok: false,
		code: "league-rule",
		rule: "salaryCap",
		by: 1,
	});
});

it("P2: the cap that leaves less is the one that counts, the board's in a tie", () => {
	const board = { cap: 500, left: 200 };
	expect(countingCap(board, null)).toEqual({ by: "board", ...board });
	expect(countingCap(board, { cap: 450, left: 200 }).by).toBe("board");
	expect(countingCap(board, { cap: 450, left: 150 })).toEqual({
		by: "league",
		cap: 450,
		left: 150,
	});
	// The academy only counts for the board's, so the higher cap may leave less.
	expect(countingCap(board, { cap: 400, left: 250 }).by).toBe("board");
});

it("an unanswered offer reserves its wage from both caps", () => {
	const rules = { minimumSalary: 20, salaryCap: 450, maxRosterSize: 4 };
	const waiting = settled(reserveOffer(club({ rules }), sign(90)));
	expect(limitsLeft(waiting)).toMatchObject({ wages: 110, leagueWages: 60 });
});

it("L3: a full squad cannot add a player", () => {
	const full = club({ rules: { minimumSalary: 20, maxRosterSize: 1 } });
	expect(settleOffer(full, sign(50))).toEqual({
		ok: false,
		code: "league-rule",
		rule: "maxRosterSize",
		by: 1,
	});
});

it("names a league rule first, then the budget, then the wage cap", () => {
	expect(settleOffer(club(), transfer(2000, 5))).toMatchObject({
		code: "league-rule",
	});
	expect(settleOffer(club(), transfer(2000, 400))).toMatchObject({
		code: "over-budget",
	});
	const rules = { minimumSalary: 20, salaryCap: 400, maxRosterSize: 4 };
	expect(settleOffer(club({ rules }), transfer(2000, 400))).toMatchObject({
		code: "league-rule",
		rule: "salaryCap",
	});
});

it("L4: a sale adds its fee and frees the wage and the spot at once", () => {
	const spent = club({ moves: [{ kind: "transfer", amount: 1000 }] });
	const after = sellContract(spent, person("mid"), 700);
	expect(limitsLeft(after)).toEqual({
		transfers: 700,
		wages: 400,
		rosterSpots: 4,
	});
	expect(after.moves.at(-1)).toEqual({ kind: "sale", amount: 700 });
	expect(settleOffer(after, transfer(700, 400)).ok).toBe(true);
});

it("D5: releasing costs this season's wage and frees it", () => {
	const after = settled(
		releaseContract(club({ transferBudget: 200 }), person("mid")),
	);
	expect(limitsLeft(after)).toEqual({
		transfers: 0,
		wages: 400,
		rosterSpots: 4,
	});
	expect(after.moves).toEqual([{ kind: "release", amount: 200 }]);
	expect(releaseContract(club({ transferBudget: 199 }), person("mid"))).toEqual(
		{
			ok: false,
			code: "over-budget",
			by: 1,
		},
	);
});

it("D3: an unanswered offer reserves its fee, wage and roster spot", () => {
	const waiting = settled(reserveOffer(club(), transfer(700, 150)));
	expect(limitsLeft(waiting)).toEqual({
		transfers: 300,
		wages: 50,
		rosterSpots: 2,
	});
	expect(waiting.contracts).toEqual(club().contracts);
	expect(waiting.moves).toEqual([]);
	const other = transfer(301, 50, "other");
	expect(settleOffer(waiting, other)).toMatchObject({
		code: "over-budget",
		by: 1,
	});
});

it("D3: a new round replaces the player's earlier offer", () => {
	const first = settled(reserveOffer(club(), transfer(700, 150)));
	const second = settled(reserveOffer(first, transfer(1000, 200)));
	expect(second.pending).toEqual([transfer(1000, 200)]);
	const signed = settled(settleOffer(second, transfer(900, 180)));
	expect(signed.pending).toEqual([]);
	expect(limitsLeft(signed)).toEqual({
		transfers: 100,
		wages: 20,
		rosterSpots: 2,
	});
});

it("D3: offers to different players add up", () => {
	const first = settled(reserveOffer(club(), transfer(600, 100)));
	const both = settled(reserveOffer(first, transfer(300, 60, "other")));
	expect(both.pending).toEqual([
		transfer(600, 100),
		transfer(300, 60, "other"),
	]);
	expect(limitsLeft(both)).toEqual({
		transfers: 100,
		wages: 40,
		rosterSpots: 1,
	});
});

it("D3: an offer that ends without a deal frees only its own reservation", () => {
	const first = settled(reserveOffer(club(), transfer(600, 100)));
	const both = settled(reserveOffer(first, renew(250)));
	expect(cancelOffer(both, person("mid"))).toEqual(first);
	expect(limitsLeft(cancelOffer(both, person("new")))).toEqual({
		transfers: 1000,
		wages: 150,
		rosterSpots: 3,
	});
	expect(cancelOffer(both, person("stranger"))).toEqual(both);
});

it("D3: a pending renewal reserves the higher of both wages", () => {
	for (const [salary, wages] of [
		[250, 150],
		[120, 200],
	] as const)
		expect(
			limitsLeft(settled(reserveOffer(club(), renew(salary)))),
		).toMatchObject({ wages, rosterSpots: 3 });
});

it("drops a pending renewal when the player leaves", () => {
	const waiting = settled(reserveOffer(club(), renew(250)));
	expect(sellContract(waiting, person("mid"), 10).pending).toEqual([]);
	expect(settled(releaseContract(waiting, person("mid"))).pending).toEqual([]);
});

it("L5: a club without money pays no fee but can still sign within its wages", () => {
	const broke = club({ transferBudget: 0 });
	expect(settleOffer(broke, transfer(1))).toMatchObject({
		code: "over-budget",
		by: 1,
	});
	expect(settleOffer(broke, sign(50)).ok).toBe(true);
	expect(settleOffer({ ...broke, wageCap: 0 }, sign(50)).ok).toBe(false);
});

it("rejects impossible operations instead of answering them", () => {
	const expired = club({ contracts: [contract("mid", 200, SEASON - 1)] });
	for (const attempt of [
		() => settleOffer(club(), renew(50, "stranger")),
		() => settleOffer(expired, renew(50)),
		() => settleOffer(club(), sign(50, "mid")),
		() =>
			settleOffer(club(), {
				kind: "sign",
				contract: contract("new", 50, SEASON - 1),
			}),
		() => sellContract(club(), person("stranger"), 10),
		// He moves up for free (plan 53, C5), so he is never signed twice.
		() =>
			settleOffer(
				club({ academy: [contract("young", 60)] }),
				sign(60, "young"),
			),
		() => releaseContract(expired, person("mid")),
		() => settleOffer(club(), transfer(-1)),
		() => settleOffer(club(), transfer(0.5)),
		() =>
			settleOffer(club(), {
				kind: "sign",
				contract: { ...contract("new", 50), salary: 50.5 },
			}),
		() => sellContract(club(), person("mid"), -1),
	])
		expect(attempt).toThrow();
});

it("rejects amounts beyond exact integers", () => {
	const amount = Number.MAX_SAFE_INTEGER;
	const rich = club({ moves: [{ kind: "sale", amount }] });
	expect(() => limitsLeft(rich)).toThrow(RangeError);
	// The total fits, but adding up to it would lose a dollar on the way.
	const swing = club({
		transferBudget: 2,
		moves: [
			{ kind: "sale", amount },
			{ kind: "transfer", amount: 3 },
		],
	});
	expect(() => limitsLeft(swing)).toThrow(RangeError);
	// No contract can be this big: the sums do not rely on it.
	const huge = { ...contract("mid", 0), salary: amount };
	const indebted = club({ contracts: [huge], wageCap: 0 });
	expect(() => settleOffer(indebted, sign(20))).toThrow(RangeError);
});

it("signs back a player whose contract expired without counting him twice", () => {
	const expired = club({ contracts: [contract("mid", 200, SEASON - 1)] });
	const after = settled(settleOffer(expired, sign(120, "mid")));
	expect(after.contracts).toEqual([contract("mid", 120)]);
});

it("staff L1: signing, paying a buyout and renewing can use exactly what is left", () => {
	const start = club({
		rules: { minimumSalary: 20, salaryCap: 480, maxRosterSize: 4 },
	});
	const bought = settled(settleOffer(start, buyout(1000, 180, "@new")));
	expect(limitsLeft(bought)).toEqual({
		transfers: 0,
		wages: 20,
		leagueWages: 0,
		rosterSpots: 3,
	});
	expect(bought.moves).toEqual([{ kind: "buyout", amount: 1000 }]);
	expect(settleOffer(start, buyout(1001, 180, "@new"))).toEqual({
		ok: false,
		code: "over-budget",
		by: 1,
	});
	for (const offer of [sign(181, "@new"), renew(281, "@coach")])
		expect(settleOffer(start, offer)).toEqual({
			ok: false,
			code: "league-rule",
			rule: "salaryCap",
			by: 1,
		});
	expect(settleOffer(club(), sign(201, "@new"))).toEqual({
		ok: false,
		code: "over-wage-cap",
		by: 1,
	});
	const renewed = settled(settleOffer(club(), renew(300, "@coach")));
	expect(renewed.contracts).toEqual([
		contract("mid", 200),
		coach(300, SEASON + 1),
	]);
	expect(limitsLeft(renewed).wages).toBe(0);
});

it("staff L2: takes no roster spot and has no league minimum wage", () => {
	const full = club({ rules: { minimumSalary: 20, maxRosterSize: 1 } });
	const waiting = settled(reserveOffer(full, sign(5, "@new")));
	expect(limitsLeft(waiting)).toMatchObject({ wages: 195, rosterSpots: 0 });
	const after = settled(settleOffer(waiting, sign(5, "@new")));
	expect(limitsLeft(after)).toMatchObject({ wages: 195, rosterSpots: 0 });
});

it("staff L3: over a lowered cap only a renewal that makes the sum fit is signed", () => {
	const over = club({ wageCap: 250 });
	expect(settleOffer(over, sign(1, "@new"))).toMatchObject({
		code: "over-wage-cap",
		by: 51,
	});
	expect(settleOffer(over, renew(51, "@coach"))).toMatchObject({
		code: "over-wage-cap",
		by: 1,
	});
	expect(settleOffer(over, renew(50, "@coach")).ok).toBe(true);
	const after = settled(releaseContract(over, person("@coach")));
	expect(limitsLeft(after)).toMatchObject({ transfers: 900, wages: 50 });
	expect(after.moves).toEqual([{ kind: "release", amount: 100 }]);
	expect(
		releaseContract(club({ transferBudget: 99 }), person("@coach")),
	).toEqual({ ok: false, code: "over-budget", by: 1 });
});

it("staff L4: offers to a player and a coach reserve together and end apart", () => {
	const first = settled(reserveOffer(club(), transfer(600, 100)));
	const both = settled(reserveOffer(first, buyout(400, 100, "@analyst")));
	expect(limitsLeft(both)).toEqual({
		transfers: 0,
		wages: 0,
		rosterSpots: 2,
	});
	expect(cancelOffer(both, person("@analyst"))).toEqual(first);
	expect(cancelOffer(both, person("new")).pending).toEqual([
		buyout(400, 100, "@analyst"),
	]);
});

it("one person has one contract: no offer for the other role while it is in force", () => {
	const academy = [contract("young", 60), coach(40, SEASON, "young-coach")];
	const own = club({ academy });
	for (const name of ["@mid", "coach", "@young", "young-coach"])
		for (const offer of [
			sign(50, name),
			buyout(10, 50, name),
			renew(50, name),
		]) {
			expect(() => settleOffer(own, offer)).toThrow(RangeError);
			expect(() => reserveOffer(own, offer)).toThrow(RangeError);
		}
	for (const name of ["@mid", "coach"]) {
		expect(() => releaseContract(own, person(name))).toThrow(RangeError);
		expect(() => sellContract(own, person(name), 10)).toThrow(RangeError);
	}
});

it("one person has one offer: the one for the other role replaces it", () => {
	const player = settled(reserveOffer(club(), sign(150)));
	const both = settled(reserveOffer(player, sign(90, "@new")));
	expect(both.pending).toEqual([sign(90, "@new")]);
	expect(limitsLeft(both)).toMatchObject({ wages: 110, rosterSpots: 3 });
	expect(cancelOffer(both, person("new")).pending).toEqual([]);
});

it("signs as staff a player whose contract expired, with a single contract", () => {
	const expired = club({ contracts: [contract("mid", 200, SEASON - 1)] });
	const after = settled(settleOffer(expired, sign(120, "@mid")));
	expect(after.contracts).toEqual([coach(120, SEASON, "mid")]);
});

it("staff: the club that loses someone gets the buyout", () => {
	const after = sellContract(club(), person("@coach"), 300);
	expect(after.contracts).toEqual([contract("mid", 200)]);
	expect(limitsLeft(after)).toMatchObject({ transfers: 1300, wages: 300 });
});

it("staff: rejects impossible operations instead of answering them", () => {
	const academy = [coach(40, SEASON, "young")];
	for (const attempt of [
		() => settleOffer(club(), sign(50, "@coach")),
		() => settleOffer(club(), renew(50, "@stranger")),
		() => settleOffer(club({ academy }), sign(50, "@young")),
		() => releaseContract(club(), person("@stranger")),
	])
		expect(attempt).toThrow(RangeError);
});

// Sequences over a small market of three clubs. The first stands for the
// user's: nothing tells it apart, which is L5.

const names = ["a", "b", "c", "d", "e", "f", "g", "h", "@w", "@x", "@y", "@z"];
const start = fc
	.tuple(
		...[0, 1, 2].map((index) =>
			fc.record({
				transferBudget: fc.integer({ min: 0, max: 300 }),
				wageCap: fc.integer({ min: 100, max: 400 }),
				salaryCap: fc.option(fc.integer({ min: 100, max: 400 }), {
					nil: undefined,
				}),
				academyWage: fc.integer({ min: 0, max: 60 }),
				salaries: fc.tuple(
					fc.integer({ min: 20, max: 150 }),
					fc.integer({ min: 20, max: 150 }),
				),
				index: fc.constant(index),
			}),
		),
	)
	.map((clubs) =>
		clubs.map(({ salaryCap, academyWage, salaries, index, ...budget }) =>
			club({
				...budget,
				rules: {
					minimumSalary: 20,
					maxRosterSize: 4,
					...(salaryCap === undefined ? {} : { salaryCap }),
				},
				contracts: [
					...salaries.map((salary, i) =>
						contract(names[index * 2 + i] ?? "", salary),
					),
					signed(names[index + 8] ?? "", 10),
				],
				academy: [contract(`young-${index}`, academyWage)],
			}),
		),
	);

const steps = fc.array(
	fc.record({
		action: fc.constantFrom(
			"settle",
			"settle",
			"reserve",
			"withdraw",
			"release",
			"lower-cap",
		),
		club: fc.nat(2),
		player: fc.constantFrom(...names),
		buyout: fc.boolean(),
		fee: fc.integer({ min: 0, max: 200 }),
		salary: fc.integer({ min: 0, max: 200 }),
	}),
	{ minLength: 1, maxLength: 20 },
);
type Step = typeof steps extends fc.Arbitrary<(infer S)[]> ? S : never;

const keyOf = (c: ClubFinances["contracts"][number]) =>
	"player" in c ? c.player : `@${c.staff}`;
const has = ({ contracts }: ClubFinances, player: string) =>
	contracts.some((c) => keyOf(c) === player);

/** What the step's club would have to offer, given who has the player. */
function offerFor(clubs: readonly ClubFinances[], step: Step): MarketOffer {
	const { player, salary, fee } = step;
	const owner = clubs.findIndex((c) => has(c, player));
	if (owner === step.club) return renew(salary, player);
	if (owner === -1) return sign(salary, player);
	return player.startsWith("@") || step.buyout
		? buyout(fee, salary, player)
		: transfer(fee, salary, player);
}

function at(clubs: readonly ClubFinances[], index: number) {
	const found = clubs[index];
	if (!found) throw new Error(`No club ${index}`);
	return found;
}

/** Applies one step to the whole market. A refusal returns the same clubs. */
function play(clubs: readonly ClubFinances[], step: Step) {
	const own = at(clubs, step.club);
	const replace = (next: ClubFinances) =>
		clubs.map((c, i) => (i === step.club ? next : c));
	if (step.action === "withdraw")
		return replace(cancelOffer(own, person(step.player)));
	if (step.action === "lower-cap")
		return replace({ ...own, wageCap: min(own.wageCap, step.salary * 2) });
	if (step.action === "release") {
		if (!has(own, step.player)) return clubs;
		const result = releaseContract(own, person(step.player));
		return result.ok ? replace(result.club) : clubs;
	}
	const offer = offerFor(clubs, step);
	const apply = step.action === "settle" ? settleOffer : reserveOffer;
	const result = apply(own, offer);
	if (!result.ok) return clubs;
	return replace(result.club).map((c, i) =>
		step.action === "settle" && i !== step.club
			? has(c, step.player)
				? sellContract(c, person(step.player), "fee" in offer ? offer.fee : 0)
				: // He is gone: a rival's offer for him no longer stands.
					cancelOffer(c, person(step.player))
			: c,
	);
}

function frozen(finances: ClubFinances) {
	const { contracts, academy, moves, pending } = finances;
	for (const list of [contracts, academy, moves, pending]) Object.freeze(list);
	return Object.freeze(finances);
}

/**
 * An independent balance of one club: running cash and one row per person,
 * where the code under test derives everything from facts and contracts.
 */
interface Model {
	cash: number;
	cap: number;
	readonly leagueCap: number | undefined;
	/** Only the board counts it. */
	readonly academy: number;
	readonly wages: Map<string, number>;
	readonly offers: Map<string, { fee: number; salary: number }>;
}

function modelOf(finances: ClubFinances) {
	const { transferBudget, wageCap, rules, contracts, academy } = finances;
	const wages = new Map<string, number>();
	for (const c of contracts) wages.set(keyOf(c), c.salary);
	const model: Model = {
		cash: transferBudget,
		cap: wageCap,
		leagueCap: rules.salaryCap,
		academy: academy.reduce((total, { salary }) => total + salary, 0),
		wages,
		offers: new Map(),
	};
	return model;
}

function balance(model: Model, skip = "") {
	const { cash, cap, leagueCap, academy, wages, offers } = model;
	// Every club has four spots, for players only.
	const left = { transfers: cash, rosterSpots: 4 };
	let squad = 0;
	for (const name of names) {
		if (name === skip) continue;
		const wage = wages.get(name);
		const offer = offers.get(name);
		if (wage === undefined && offer === undefined) continue;
		left.transfers -= offer?.fee ?? 0;
		squad += max(wage ?? 0, offer?.salary ?? 0);
		if (!name.startsWith("@")) left.rosterSpots -= 1;
	}
	return {
		...left,
		wages: cap - squad - academy,
		leagueWages: leagueCap === undefined ? undefined : leagueCap - squad,
	};
}

function accepts(model: Model, name: string, fee: number, salary: number) {
	const left = balance(model, name);
	const eligible =
		name.startsWith("@") || (salary >= 20 && left.rosterSpots >= 1);
	return (
		eligible &&
		salary <= (left.leagueWages ?? salary) &&
		fee <= left.transfers &&
		salary <= left.wages
	);
}

/** Applies the step to the models, unless it breaks a limit. */
function playModel(models: readonly Model[], step: Step) {
	const own = models[step.club];
	if (!own) throw new Error(`No club ${step.club}`);
	const { action, player, salary } = step;
	if (action === "withdraw") own.offers.delete(player);
	if (action === "lower-cap") own.cap = min(own.cap, salary * 2);
	if (action === "release") {
		const wage = own.wages.get(player);
		if (wage === undefined || wage > balance(own).transfers) return;
		own.cash -= wage;
		own.wages.delete(player);
		own.offers.delete(player);
	}
	if (action !== "settle" && action !== "reserve") return;
	const seller = models.find((m) => m !== own && m.wages.has(player));
	const fee = seller ? step.fee : 0;
	if (!accepts(own, player, fee, salary)) return;
	if (action === "reserve") {
		own.offers.set(player, { fee, salary });
		return;
	}
	for (const model of models) {
		model.offers.delete(player);
		model.wages.delete(player);
	}
	own.wages.set(player, salary);
	own.cash -= fee;
	if (seller) seller.cash += fee;
}

it("L1, L2, L4, L5: every sequence matches an independent balance in all clubs", () => {
	fc.assert(
		fc.property(start, steps, (initial, sequence) => {
			let clubs: readonly ClubFinances[] = initial.map(frozen);
			const models = initial.map(modelOf);
			for (const step of sequence) {
				// Frozen, so an operation that edits its input throws.
				clubs = play(clubs, step).map(frozen);
				playModel(models, step);
				expect(clubs.map((c) => limitsLeft(c))).toEqual(
					models.map((m) => balance(m)),
				);
				expect(clubs.map((c) => modelOf(c).wages)).toEqual(
					models.map((m) => m.wages),
				);
				for (const { transfers, rosterSpots } of clubs.map(limitsLeft)) {
					expect(transfers).toBeGreaterThanOrEqual(0);
					expect(rosterSpots).toBeGreaterThanOrEqual(0);
				}
			}
		}),
	);
});

const newcomers = ["b", "c", "d", "@e"];
const terms = fc.record({
	fee: fc.nat(200),
	salary: fc.integer({ min: 20, max: 200 }),
});

function inOrder(offers: readonly MarketOffer[], order: readonly number[]) {
	return order.flatMap((index) => offers[index] ?? []);
}

const anyOrder = fc.shuffledSubarray([0, 1, 2, 3, 4], { minLength: 5 });

it("D3: offers that exactly fill the limits are all accepted and settle in any order", () => {
	fc.assert(
		fc.property(
			fc.array(terms, { minLength: 4, maxLength: 4 }),
			fc.integer({ min: 20, max: 200 }),
			fc.integer({ min: 20, max: 200 }),
			anyOrder,
			anyOrder,
			(signings, wage, renewed, sent, answered) => {
				const offers = [
					renew(renewed, "a"),
					...newcomers.map((name, i) => {
						const { fee, salary } = signings[i] ?? { fee: 0, salary: 20 };
						return buyout(fee, salary, name);
					}),
				];
				const total = (key: "fee" | "salary") =>
					signings.reduce((sum, offer) => sum + offer[key], 0);
				let current = club({
					rules: { minimumSalary: 20, maxRosterSize: 4 },
					transferBudget: total("fee"),
					wageCap: 10 + max(wage, renewed) + total("salary"),
					contracts: [contract("a", wage), coach(10)],
				});
				for (const offer of inOrder(offers, sent))
					current = settled(reserveOffer(current, offer));
				expect(current.pending).toHaveLength(5);
				expect(limitsLeft(current)).toEqual({
					transfers: 0,
					wages: 0,
					rosterSpots: 0,
				});
				for (const offer of inOrder(offers, answered))
					current = settled(settleOffer(current, offer));
				expect(current.pending).toEqual([]);
				expect(limitsLeft(current)).toEqual({
					transfers: 0,
					wages: max(wage, renewed) - renewed,
					rosterSpots: 0,
				});
			},
		),
	);
});

it("a refusal gives the exact amount that breaks the limit", () => {
	fc.assert(
		fc.property(
			start,
			fc.integer({ min: 0, max: 500 }),
			fc.integer({ min: 0, max: 500 }),
			([own], fee, salary) => {
				if (!own) throw new Error("No club");
				const result = settleOffer(own, transfer(fee, salary));
				if (result.ok) return;
				const amended = (by: number) => {
					if (result.code === "over-budget") return transfer(fee - by, salary);
					const raise =
						result.code === "league-rule" && result.rule === "minimumSalary";
					return transfer(fee, raise ? salary + by : salary - by);
				};
				const reason = ({ ...answer }: ReturnType<typeof settleOffer>) =>
					answer.ok
						? null
						: `${answer.code} ${"rule" in answer ? answer.rule : ""}`;
				expect(result.by).toBeGreaterThan(0);
				// Wages can be so far over the cap that no legal salary fits.
				const wages =
					result.code === "over-wage-cap" ||
					(result.code === "league-rule" && result.rule === "salaryCap");
				if (wages && salary - result.by < 20) return;
				expect(reason(settleOffer(own, amended(result.by - 1)))).toBe(
					reason(result),
				);
				expect(reason(settleOffer(own, amended(result.by)))).not.toBe(
					reason(result),
				);
			},
		),
	);
});
