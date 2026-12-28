import { describe, expect, it } from "vitest";
import { DECISION_FACTORS, marketOpinions, marketQueries } from "../index";

// Plan 17, U1 to U4 (#1620): what a player says of the offers under way, in
// steps, and nothing that tells the bar an offer has to reach.

const reasons = DECISION_FACTORS.map((factor) => ({
	factor,
	weight: 1,
	effect: -2,
}));
const opinion = { answer: "counter", ask: 420_000, reasons };
const limits = {
	transfers: 1_000,
	wages: -5,
	leagueWages: null,
	wageLimit: { by: "board", cap: 900_000, left: -5 },
	roster: { players: 6, min: 5, max: 10 },
	reserved: { transfers: 0, wages: 0, players: 0 },
	minimumSalary: 20_000,
};
const received = {
	offerId: "market-2026-0-forge-rookie",
	opinion,
	club: {
		teamLevel: 82,
		goal: null,
		rival: null,
		place: "away",
		seasons: 0,
		countedSeasons: 0,
	},
	upsets: false,
	raise: "sells",
	sale: { refusal: null, limits },
};
const empty = { received: [], own: null, request: null };
const accepts = (change: object) =>
	marketOpinions.safeParse({ ...empty, ...change }).success;

describe("market.opinions", () => {
	it.each([
		{},
		{ received: [received] },
		{ received: [{ ...received, upsets: null }] },
		{ own: { offerId: received.offerId, opinion, met: "signs" } },
		{
			request: {
				kind: "leave",
				until: 28,
				refusal: null,
				upsets: true,
				reasons,
			},
		},
	])("reads %o", (change) => {
		expect(accepts(change)).toBe(true);
	});

	it.each([
		{ received: [{ ...received, most: 9 }] },
		{ received: [{ ...received, opinion: { ...opinion, threshold: 2 } }] },
		{
			request: {
				kind: "leave",
				until: 28,
				refusal: null,
				upsets: true,
				reasons: reasons.map((reason) => ({ ...reason, points: -8 })),
			},
		},
		{
			request: {
				kind: "leave",
				until: 28,
				refusal: null,
				upsets: true,
				reasons: reasons.slice(1),
			},
		},
	])("has no place for %o", (change) => {
		expect(accepts(change)).toBe(false);
	});

	it("asks for one player or one of the staff", () => {
		const params = marketQueries["market.opinions"];
		expect(params.safeParse({ player: "rookie" }).success).toBe(true);
		expect(params.safeParse({ staff: "coach" }).success).toBe(true);
		expect(params.safeParse({}).success).toBe(false);
	});
});
