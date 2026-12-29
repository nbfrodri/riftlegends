import { describe, expect, it } from "vitest";
import { DECISION_FACTORS, marketOutlook, marketQueries } from "../index";

// Plan 17, F1 to F3 (#1885): how a player sees the user's club, in steps, and
// nothing that tells the bar an offer has to reach.

const club = {
	teamLevel: 82,
	goal: "international",
	rival: "rookie",
	place: "home",
	seasons: 0,
	countedSeasons: 0,
};
const outlook = {
	reasons: DECISION_FACTORS.map((factor) => ({
		factor,
		weight: 1,
		effect: 0,
		estimated: false,
	})),
	here: club,
	now: null,
	prefers: "long",
	importSlot: null,
	actions: {
		offer: { refusal: { code: "window-closed", params: {} } },
		clause: { refusal: null },
		renew: null,
		sell: null,
		release: null,
	},
};
const accepts = (change: object) =>
	marketOutlook.safeParse({ ...outlook, ...change }).success;
const reasons = (change: object) => ({
	reasons: outlook.reasons.map((reason) => ({ ...reason, ...change })),
});

describe("market.outlook", () => {
	it.each([
		{},
		{ now: { ...club, goal: null, rival: null } },
		{ importSlot: "takes" },
		{ importSlot: "replaces" },
		reasons({ effect: -3, weight: 2, estimated: true }),
		{
			actions: {
				...outlook.actions,
				release: { refusal: null, cost: 650_000 },
			},
		},
	])("reads %o", (change) => {
		expect(accepts(change)).toBe(true);
	});

	it.each([
		{ threshold: 2 },
		{ utility: -4 },
		{ unsettled: true },
		{ fairSalary: 900_000 },
		reasons({ points: -8 }),
		reasons({ effect: 4 }),
		reasons({ effect: 0.5 }),
		{ reasons: outlook.reasons.slice(1) },
	])("has no place for %o", (change) => {
		expect(accepts(change)).toBe(false);
	});

	it.each(["market.outlook", "market.opening"] as const)(
		"%s asks for one player, or one of the staff and a post",
		(query) => {
			const asks = (params: object) =>
				marketQueries[query].safeParse(params).success;
			const post = { role: "headCoach" };
			expect(asks({ player: "rookie" })).toBe(true);
			expect(asks({ staff: "coach" })).toBe(true);
			expect(asks({ staff: "coach", post })).toBe(true);
			expect(asks({})).toBe(false);
			expect(asks({ player: "rookie", post })).toBe(false);
			expect(asks({ player: "rookie", staff: "coach" })).toBe(false);
			expect(asks({ staff: "coach", post: { role: "analyst" } })).toBe(false);
		},
	);
});
