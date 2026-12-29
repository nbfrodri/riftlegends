import { describe, expect, it } from "vitest";
import {
	decodeFact,
	encodeFact,
	MAX_CONTRACT_MONEY,
	marketCommands,
	marketFacts,
	marketNegotiation,
	savedMarket,
} from "../index";

// Plan 17, N1 to N6 (#1617): what the market tells and keeps of an offer.

const accepts = (fact: object) =>
	marketFacts.schema.safeParse({ position: 3, ...fact }).success;

describe("market.transferred", () => {
	const transfer = {
		type: "market.transferred",
		position: 3,
		player: "rookie",
		from: "a",
		to: "b",
		fee: 125_000,
	};

	it.each([
		{},
		{ day: -3 },
		{ fee: 0 },
		{ from: null, fee: 0 },
		{ to: null, fee: 0 },
	])("round-trips %o: a transfer, a signing or a release", (change) => {
		const fact = { ...transfer, ...change };
		expect(decodeFact(marketFacts, encodeFact(fact))).toEqual(fact);
	});

	it.each([
		{ fee: undefined },
		{ fee: -1 },
		{ fee: 0.5 },
		{ fee: Number.MAX_SAFE_INTEGER + 1 },
		{ value: 100_000 },
		{ buyout: 150_000 },
		{ from: null, to: null, fee: 0 },
		// Nobody receives the fee of a free agent.
		{ from: null },
		{ to: null },
	])("rejects %o", (change) => {
		expect(accepts({ ...transfer, ...change })).toBe(false);
	});
});

const terms = { fee: 900, salary: 100, years: 2 };
const made = {
	type: "market.offerMade",
	offerId: "market-2026-0-a-rookie",
	from: "a",
	to: "b",
	player: "rookie",
	kind: "transfer",
	round: 1,
	...terms,
	buyout: 1_200,
};
const answered = {
	type: "market.offerAnswered",
	offerId: made.offerId,
	by: "player",
	answer: "counter",
	ask: 130,
	components: [{ factor: "money", weight: 1, points: -3 }],
};

describe("the facts of an offer", () => {
	it("name a player, or a staff member with the post offered", () => {
		const { player: _, ...unnamed } = made;
		const post = { role: "headCoach" };
		expect(accepts(made)).toBe(true);
		expect(accepts({ ...unnamed, staff: "coach", post })).toBe(true);
		expect(accepts(unnamed)).toBe(false);
		expect(accepts({ ...unnamed, staff: "coach" })).toBe(false);
		expect(accepts({ ...made, post })).toBe(false);
		expect(accepts({ ...made, staff: "coach", post })).toBe(false);
	});

	it.each(["accept", "reject", "interested", "expired", "withdrawn"])(
		"tell of the answer %s without a figure",
		(answer) => {
			const { ask: _, ...plain } = answered;
			expect(accepts({ ...plain, answer })).toBe(true);
			expect(accepts({ ...answered, answer })).toBe(false);
		},
	);

	it("ask for a figure in a counter, and never tell the hidden threshold", () => {
		expect(accepts(answered)).toBe(true);
		expect(accepts({ ...answered, ask: undefined })).toBe(false);
		expect(accepts({ ...answered, threshold: 4 })).toBe(false);
		expect(accepts({ ...answered, utility: 4 })).toBe(false);
	});
});

it("contract.renewed names one person and the terms signed", () => {
	const contract = { salary: 100, untilSeason: 2028, buyout: 300 };
	const renewed = { type: "contract.renewed", team: "a", contract };
	expect(accepts({ ...renewed, player: "rookie" })).toBe(true);
	expect(accepts({ ...renewed, staff: "coach" })).toBe(true);
	expect(accepts(renewed)).toBe(false);
	expect(accepts({ ...renewed, player: "rookie", staff: "coach" })).toBe(false);
});

it("an AI club's reasons are its points by factor and its manager's profile", () => {
	const profile = { profile: "saver", points: -2 };
	const withReasons = (decision: object) => accepts({ ...made, decision });
	expect(withReasons({ points: { need: 10, cost: -3 } })).toBe(true);
	expect(withReasons({ points: { need: 10 }, profile })).toBe(true);
	expect(withReasons({ points: { luck: 10 } })).toBe(false);
	expect(withReasons({ points: { need: 0.5 } })).toBe(false);
	expect(withReasons({ profile })).toBe(false);
});

describe("market.offer", () => {
	const schema = marketCommands["market.offer"];
	const offer = { player: "rookie", ...terms };

	it.each([
		{ fee: MAX_CONTRACT_MONEY, salary: MAX_CONTRACT_MONEY },
		{ years: 1 },
		{ years: 3 },
	])("takes %o", (change) => {
		expect(schema.safeParse({ ...offer, ...change }).success).toBe(true);
	});

	it.each([
		{ fee: MAX_CONTRACT_MONEY + 1 },
		{ salary: MAX_CONTRACT_MONEY + 1 },
		{ salary: 0.5 },
		{ years: 0 },
		{ years: 4 },
	])("refuses %o", (change) => {
		expect(schema.safeParse({ ...offer, ...change }).success).toBe(false);
	});
});

describe("a saved negotiation", () => {
	const saved = {
		offerId: made.offerId,
		from: "a",
		to: "b",
		player: "rookie",
		kind: "transfer",
		round: 1,
		...terms,
		season: 2026,
		window: 0,
		status: "received",
	};
	const free = { to: null, fee: 0, kind: "sign", status: "interested" };

	it.each([
		{},
		{ kind: "buyout" },
		{ status: "over", round: 3 },
		free,
		{ to: "a", fee: 0, kind: "renew", status: "open" },
	])("is one with %o", (change) => {
		expect(marketNegotiation.safeParse({ ...saved, ...change }).success).toBe(
			true,
		);
	});

	it.each([
		{ to: null },
		{ to: "a" },
		{ ...free, fee: 1 },
		{ ...free, status: "received" },
		{ status: "interested" },
		{ kind: "renew" },
		{ to: "a", fee: 0, kind: "renew", status: "received" },
		{ round: 4 },
	])("is not one with %o", (change) => {
		expect(marketNegotiation.safeParse({ ...saved, ...change }).success).toBe(
			false,
		);
	});
});

describe("the requests of a player (R1 to R5, #1618)", () => {
	const requested = {
		type: "player.requested",
		player: "rookie",
		kind: "renew",
		until: 91,
		components: [{ factor: "loyalty", weight: 1, points: 2 }],
	};
	const resolved = {
		type: "player.requestResolved",
		player: "rookie",
		kind: "leave",
		answer: "expired",
	};

	it.each(["renew", "minutes", "leave"])("tell of asking to %s", (kind) => {
		expect(accepts({ ...requested, kind })).toBe(true);
		expect(accepts({ ...resolved, kind })).toBe(true);
	});

	it.each(["accept", "reject", "expired", "withdrawn"])(
		"end with %s",
		(answer) => {
			expect(accepts({ ...resolved, answer })).toBe(true);
		},
	);

	it("can name a missed season as the reason for leaving", () => {
		const leave = { ...requested, kind: "leave", missedSeason: true };
		expect(accepts(leave)).toBe(true);
	});

	it("never tell the hidden threshold", () => {
		expect(accepts({ ...requested, threshold: 3 })).toBe(false);
		expect(accepts({ ...resolved, answer: "counter" })).toBe(false);
	});

	it("contract.expired names one person and the club they leave", () => {
		const expired = { type: "contract.expired", team: "a" };
		expect(accepts({ ...expired, player: "rookie" })).toBe(true);
		expect(accepts({ ...expired, staff: "coach" })).toBe(true);
		expect(accepts(expired)).toBe(false);
		expect(accepts({ ...expired, player: "rookie", staff: "coach" })).toBe(
			false,
		);
	});

	it("market.listed says whether he is for sale", () => {
		const listed = { type: "market.listed", player: "rookie" };
		expect(accepts({ ...listed, listed: true })).toBe(true);
		expect(accepts(listed)).toBe(false);
	});

	it("are saved with one open per player, and may be missing", () => {
		const market = { negotiations: [], unsettled: [], joined: {} };
		const request = {
			player: "rookie",
			kind: "renew",
			window: 1,
			until: 91,
			status: "open",
		};
		const reads = (extra: object) =>
			savedMarket.safeParse({ ...market, ...extra }).success;
		expect(reads({})).toBe(true);
		expect(
			reads({ requests: [request], listed: ["b"], treatment: { b: -2 } }),
		).toBe(true);
		const leave = { ...request, kind: "leave" };
		expect(reads({ requests: [{ ...leave, missedSeason: true }] })).toBe(true);
		expect(reads({ requests: [request, leave] })).toBe(false);
		expect(reads({ requests: [{ ...request, status: "met" }, leave] })).toBe(
			true,
		);
	});
});

it("a release names the one person who leaves, and the club", () => {
	const released = { type: "contract.released", team: "forge" };
	expect(accepts({ ...released, player: "p1" })).toBe(true);
	expect(accepts({ ...released, staff: "coach" })).toBe(true);
	expect(accepts(released)).toBe(false);
	expect(accepts({ ...released, player: "p1", staff: "coach" })).toBe(false);
});

it("the staff's commands never say a fee, which is always the clause", () => {
	const { "staff.offer": offer, "staff.release": release } = marketCommands;
	const terms = { staff: "coach", salary: 1, years: 2 };
	const post = { role: "headCoach" };
	expect(offer.safeParse(terms).success).toBe(true);
	expect(offer.safeParse({ ...terms, post }).success).toBe(true);
	expect(offer.safeParse({ ...terms, post, fee: 1 }).success).toBe(false);
	expect(offer.safeParse({ ...terms, years: 4 }).success).toBe(false);
	expect(release.safeParse({ staff: "coach" }).success).toBe(true);
});

it("listing says the player and whether he is for sale; releasing, only who", () => {
	const { "market.setListed": list, "contract.release": release } =
		marketCommands;
	expect(list.safeParse({ player: "p1", listed: true }).success).toBe(true);
	expect(list.safeParse({ player: "p1" }).success).toBe(false);
	expect(release.safeParse({ player: "p1" }).success).toBe(true);
	expect(release.safeParse({ player: "p1", cost: 1 }).success).toBe(false);
	expect(release.safeParse({ staff: "coach" }).success).toBe(false);
});
