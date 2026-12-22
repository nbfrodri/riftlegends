import { playerContract, staffContract } from "@rift-legends/contracts";
import fc from "fast-check";
import { expect, it } from "vitest";
import { max, min } from "../math/int";
import {
	type ClubFinances,
	limitsLeft,
	type MarketOffer,
	releasePlayer,
	reserveOffer,
	sellPlayer,
	settleOffer,
} from "./limits";

const SEASON = 2027;
const players = playerContract(1);
const staff = staffContract(1);

function contract(player: string, salary: number, untilSeason = SEASON) {
	const terms = { player, salary, untilSeason, estimated: [] };
	return players.parse(terms);
}

function coach(salary: number, untilSeason = SEASON) {
	const terms = { staff: "coach", salary, untilSeason, estimated: [] };
	return staff.parse(terms);
}

function club(changes: Partial<ClubFinances> = {}): ClubFinances {
	return {
		season: SEASON,
		rules: { minimumSalary: 20, maxRosterSize: 4 },
		transferBudget: 1000,
		wageCap: 500,
		moves: [],
		contracts: [contract("mid", 200), coach(100)],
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
const sign = (salary: number, player = "new"): MarketOffer => ({
	kind: "sign",
	contract: contract(player, salary),
});
const renew = (salary: number, player = "mid"): MarketOffer => ({
	kind: "renew",
	contract: contract(player, salary, SEASON + 1),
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
	expect(limitsLeft(sellPlayer(over, "mid", 0)).wages).toBe(150);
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
	expect(limitsLeft(capped).wages).toBe(100);
	expect(settleOffer(capped, sign(101))).toMatchObject({
		code: "over-wage-cap",
		by: 1,
	});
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
});

it("L4: a sale adds its fee and frees the wage and the spot at once", () => {
	const spent = club({ moves: [{ kind: "transfer", amount: 1000 }] });
	const after = sellPlayer(spent, "mid", 700);
	expect(limitsLeft(after)).toEqual({
		transfers: 700,
		wages: 400,
		rosterSpots: 4,
	});
	expect(after.moves.at(-1)).toEqual({ kind: "sale", amount: 700 });
	expect(settleOffer(after, transfer(700, 400)).ok).toBe(true);
});

it("D5: releasing costs this season's wage and frees it", () => {
	const after = settled(releasePlayer(club({ transferBudget: 200 }), "mid"));
	expect(limitsLeft(after)).toEqual({
		transfers: 0,
		wages: 400,
		rosterSpots: 4,
	});
	expect(after.moves).toEqual([{ kind: "release", amount: 200 }]);
	expect(releasePlayer(club({ transferBudget: 199 }), "mid")).toEqual({
		ok: false,
		code: "over-budget",
		by: 1,
	});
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
	expect(sellPlayer(waiting, "mid", 10).pending).toEqual([]);
	expect(settled(releasePlayer(waiting, "mid")).pending).toEqual([]);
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
		() => sellPlayer(club(), "stranger", 10),
		() => releasePlayer(expired, "mid"),
		() => settleOffer(club(), transfer(-1)),
		() => settleOffer(club(), transfer(0.5)),
		() =>
			settleOffer(club(), {
				kind: "sign",
				contract: { ...contract("new", 50), salary: 50.5 },
			}),
		() => sellPlayer(club(), "mid", -1),
	])
		expect(attempt).toThrow();
});

it("rejects amounts beyond exact integers", () => {
	const amount = Number.MAX_SAFE_INTEGER;
	const rich = club({ moves: [{ kind: "sale", amount }] });
	expect(() => limitsLeft(rich)).toThrow(RangeError);
});

it("signs back a player whose contract expired without counting him twice", () => {
	const expired = club({ contracts: [contract("mid", 200, SEASON - 1)] });
	const after = settled(settleOffer(expired, sign(120, "mid")));
	expect(after.contracts).toEqual([contract("mid", 120)]);
});

// Sequences over a small market of three clubs. The first stands for the
// user's: nothing tells it apart, which is L5.

const names = ["a", "b", "c", "d", "e", "f", "g", "h"];
const start = fc
	.tuple(
		...[0, 1, 2].map((index) =>
			fc.record({
				transferBudget: fc.integer({ min: 0, max: 300 }),
				wageCap: fc.integer({ min: 100, max: 400 }),
				salaryCap: fc.option(fc.integer({ min: 100, max: 400 }), {
					nil: undefined,
				}),
				salaries: fc.tuple(
					fc.integer({ min: 20, max: 150 }),
					fc.integer({ min: 20, max: 150 }),
				),
				index: fc.constant(index),
			}),
		),
	)
	.map((clubs) =>
		clubs.map(({ salaryCap, salaries, index, ...budget }) =>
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
					coach(10),
				],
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

const has = ({ contracts }: ClubFinances, player: string) =>
	contracts.some((c) => "player" in c && c.player === player);

/** What the step's club would have to offer, given who has the player. */
function offerFor(clubs: readonly ClubFinances[], step: Step): MarketOffer {
	const { player, salary, fee, buyout } = step;
	const owner = clubs.findIndex((c) => has(c, player));
	if (owner === step.club) return renew(salary, player);
	if (owner === -1) return sign(salary, player);
	return transfer(fee, salary, player, buyout ? "buyout" : "transfer");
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
		return replace({
			...own,
			pending: own.pending.filter((o) => o.contract.player !== step.player),
		});
	if (step.action === "lower-cap")
		return replace({ ...own, wageCap: min(own.wageCap, step.salary * 2) });
	if (step.action === "release") {
		if (!has(own, step.player)) return clubs;
		const result = releasePlayer(own, step.player);
		return result.ok ? replace(result.club) : clubs;
	}
	const offer = offerFor(clubs, step);
	const apply = step.action === "settle" ? settleOffer : reserveOffer;
	const result = apply(own, offer);
	if (!result.ok) return clubs;
	return replace(result.club).map((c, i) =>
		step.action === "settle" && i !== step.club
			? has(c, step.player)
				? sellPlayer(c, step.player, "fee" in offer ? offer.fee : 0)
				: {
						...c,
						// He is gone: a rival's offer for him no longer stands.
						pending: c.pending.filter((o) => o.contract.player !== step.player),
					}
			: c,
	);
}

function frozen(finances: ClubFinances) {
	const { contracts, moves, pending } = finances;
	for (const list of [contracts, moves, pending]) Object.freeze(list);
	return Object.freeze(finances);
}

const wages = ({ contracts }: ClubFinances) =>
	contracts.reduce((sum, c) => sum + c.salary, 0);

it("L1, L2, L4, L5: no sequence of operations breaks a limit in any club", () => {
	fc.assert(
		fc.property(start, steps, (initial, sequence) => {
			let clubs: readonly ClubFinances[] = initial.map(frozen);
			let cash = initial.map((c) => c.transferBudget);
			for (const step of sequence) {
				const before = clubs;
				// Frozen, so an operation that edits its input throws.
				clubs = play(before, step).map(frozen);
				// The money ledger, kept here from the players who moved.
				cash = cash.map((amount, i) => {
					if (step.action === "release")
						return amount - max(0, wages(at(before, i)) - wages(at(clubs, i)));
					if (step.action !== "settle") return amount;
					const had = has(at(before, i), step.player);
					const holds = has(at(clubs, i), step.player);
					const paid = before.some((c) => has(c, step.player)) ? step.fee : 0;
					return amount + (Number(had) - Number(holds)) * paid;
				});
				for (const [i, after] of clubs.entries()) {
					const previous = wages(at(before, i));
					const cap = min(
						after.wageCap,
						after.rules.salaryCap ?? Number.MAX_SAFE_INTEGER,
					);
					const reserved = after.pending.reduce(
						(sum, o) => sum + ("fee" in o ? o.fee : 0),
						0,
					);
					const left = limitsLeft(after);
					expect(left.transfers).toBe((cash[i] ?? 0) - reserved);
					expect(left.transfers).toBeGreaterThanOrEqual(0);
					expect(left.rosterSpots).toBeGreaterThanOrEqual(0);
					// Above the cap only by contracts signed before it fell (P6).
					if (wages(after) > previous)
						expect(wages(after)).toBeLessThanOrEqual(cap);
				}
			}
		}),
	);
});

it("D3: every reserved offer can still be settled, in any order", () => {
	fc.assert(
		fc.property(start, steps, fc.boolean(), ([own], sequence, reverse) => {
			if (!own) throw new Error("No club");
			let current = own;
			for (const step of sequence) {
				const result = reserveOffer(
					current,
					offerFor([current], { ...step, club: 0 }),
				);
				if (result.ok) current = result.club;
			}
			const offers = reverse ? [...current.pending].reverse() : current.pending;
			for (const offer of offers)
				current = settled(settleOffer(current, offer));
			expect(current.pending).toEqual([]);
		}),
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
				if (result.code === "over-wage-cap" && salary - result.by < 20) return;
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
