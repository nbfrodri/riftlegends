import { expect, it } from "vitest";
import type { Career } from "./career";
import { careerOf, marketCareer } from "./market.fixtures";
import { hush } from "./market-quiet";

// Plan 17 (#1619): what the career keeps of the AI clubs' business. A deal
// always comes with its offer, which says why the club wanted him.

const offerId = "market-2026-0-breakwater-shoal-sub";

/** A round in which an AI club offered to a free agent, who is now `status`. */
function round(status: "interested" | "rejected") {
	const before = careerOf(marketCareer({ free: true }));
	const offer = {
		offerId,
		window: 0,
		from: "breakwater",
		to: null,
		player: "shoal-sub",
		kind: "sign",
		round: 1,
		fee: 0,
		salary: 60_000,
		years: 1,
		season: 2026,
		status,
	} as unknown as Career["market"]["negotiations"][number];
	const career = {
		...before,
		market: { ...before.market, negotiations: [offer] },
	};
	const made = {
		type: "market.offerMade",
		offerId,
		player: "shoal-sub",
		from: "breakwater",
		kind: "sign",
	};
	return hush(before, { career, facts: [made] }).facts;
}

it("tells an offer whose answer waits for another day, as he may sign then", () => {
	expect(round("interested")).toHaveLength(1);
});

it("never tells one that is over and signed nobody", () => {
	expect(round("rejected")).toEqual([]);
});
