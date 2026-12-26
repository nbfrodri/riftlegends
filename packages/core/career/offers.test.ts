import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { max, min } from "../math/int";
import {
	expiredFacts,
	type OfferClub,
	type OfferContext,
	type OpenOffer,
	offerClubs,
	offersToAnswer,
	preseasonOffers,
	receivedFact,
	vacancyOffers,
} from "./offers";
import { maxOfferLevel, REPUTATION_MAX } from "./reputation";

// Plan 14 §6.2, O7 to O15 and C6: preseason and vacancy offers come from the
// `career.offers` RNG stream, with a quality that follows the reputation.

const clubs: readonly OfferClub[] = offerClubs(
	Array.from({ length: 20 }, (_, index) => ({
		id: `t${index + 1}`,
		region: index < 10 ? "eu" : "kr",
		rank: index + 1,
	})),
);

const context = (over: Partial<OfferContext> = {}): OfferContext => ({
	seed: 7,
	season: 2026,
	day: 0,
	enabled: true,
	reputation: REPUTATION_MAX,
	waitedDays: 0,
	clubs,
	current: "t5",
	previous: null,
	region: "eu",
	promotion: false,
	open: [],
	...over,
});

const seeds = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const level = (team: string) =>
	(clubs.find(({ id }) => id === team) as OfferClub).level;

describe("preseason offers from their own stream (O7)", () => {
	it("gives the same offers for the same inputs", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				expect(preseasonOffers(context({ seed }))).toEqual(
					preseasonOffers(context({ seed })),
				);
			}),
		);
	});

	it("gives the same offers whatever the order of the clubs", async () => {
		const shuffled = fc.shuffledSubarray([...clubs], {
			minLength: clubs.length,
		});
		await fc.assert(
			fc.property(seeds, shuffled, (seed, order) => {
				expect(preseasonOffers(context({ seed, clubs: order }))).toEqual(
					preseasonOffers(context({ seed })),
				);
			}),
		);
	});

	it("gives other offers for another seed", () => {
		const all = new Set(
			Array.from({ length: 30 }, (_, seed) =>
				JSON.stringify(preseasonOffers(context({ seed }))),
			),
		);
		expect(all.size).toBeGreaterThan(1);
	});

	it("gives 0 to 3 offers, and some seeds give none", () => {
		const counts = Array.from(
			{ length: 60 },
			(_, seed) => preseasonOffers(context({ seed })).length,
		);
		expect(counts.reduce(min)).toBe(0);
		expect(counts.reduce(max)).toBeLessThanOrEqual(3);
		expect(counts.reduce(max)).toBeGreaterThan(0);
	});

	it("depends on the season and the day only through its stream", () => {
		const base = preseasonOffers(context());
		const again = preseasonOffers(context({ season: 2026, day: 0 }));
		expect(again).toEqual(base);
		const days = new Set(
			Array.from({ length: 30 }, (_, day) =>
				JSON.stringify(preseasonOffers(context({ day })).map((o) => o.team)),
			),
		);
		expect(days.size).toBeGreaterThan(1);
	});

	it("never offers with the option off, whatever the seed (D2)", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				expect(preseasonOffers(context({ seed, enabled: false }))).toEqual([]);
				expect(
					vacancyOffers({
						...context({ seed, enabled: false }),
						vacancies: ["t1"],
					}),
				).toEqual([]);
			}),
		);
	});
});

// D1 of plan 52's extension: a proposal the user has not decided on.
describe("clubs that lose patience, in preseason (M6)", () => {
	it("draws the same as before without any (property)", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				expect(
					preseasonOffers(context({ seed, impatient: new Set() })),
				).toEqual(preseasonOffers(context({ seed })));
			}),
		);
	});

	it("gives each twice the weight, which means nothing if all have lost it", () => {
		const times = (impatient: ReadonlySet<string>) =>
			Array.from({ length: 2000 }, (_, seed) =>
				preseasonOffers(context({ seed, impatient })),
			).filter((offers) => offers.some(({ team }) => team === "t10")).length;
		const calm = times(new Set());
		// Under double: up to three clubs are drawn, and each only once.
		const alone = times(new Set(["t10"]));
		expect(alone).toBeGreaterThan(calm * 1.4);
		expect(alone).toBeLessThan(calm * 2);
		const all = times(new Set(clubs.map(({ id }) => id)));
		expect(all).toBeGreaterThan(calm * 0.8);
		expect(all).toBeLessThan(calm * 1.2);
	});

	it("never brings a club over the ceiling of the reputation", async () => {
		const every = new Set(clubs.map(({ id }) => id));
		await fc.assert(
			fc.property(seeds, (seed) => {
				const limited = { seed, reputation: 4000, impatient: every };
				for (const { team } of preseasonOffers(context(limited)))
					expect(level(team)).toBeLessThanOrEqual(maxOfferLevel(4000, 0));
			}),
		);
	});
});

describe("mid-season vacancies (O12)", () => {
	it("offers only the clubs whose vacancy opened", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				const offers = vacancyOffers({
					...context({ seed }),
					vacancies: ["t1", "t2"],
				});
				for (const offer of offers) {
					expect(["t1", "t2"]).toContain(offer.team);
					expect(offer.kind).toBe("vacancy");
				}
			}),
		);
	});

	it("gives nothing when no club let its manager go", () => {
		expect(vacancyOffers({ ...context(), vacancies: [] })).toEqual([]);
	});

	it("offers a vacant club that fits the reputation", () => {
		const offers = vacancyOffers({ ...context(), vacancies: ["t2"] });
		expect(offers.map(({ team }) => team)).toEqual(["t2"]);
	});
});

describe("the quality follows the reputation and the wait (O13)", () => {
	it("never offers a club above the ceiling", async () => {
		await fc.assert(
			fc.property(
				seeds,
				fc.integer({ min: 0, max: REPUTATION_MAX }),
				fc.integer({ min: 0, max: 200 }),
				(seed, reputation, waitedDays) => {
					const ceiling = maxOfferLevel(reputation, waitedDays);
					for (const offer of preseasonOffers(
						context({ seed, reputation, waitedDays, current: null }),
					))
						expect(level(offer.team)).toBeLessThanOrEqual(ceiling);
				},
			),
		);
	});

	it("lowers the ceiling the longer the user waits, and never raises it with less reputation", async () => {
		expect(maxOfferLevel(REPUTATION_MAX, 100)).toBeLessThan(
			maxOfferLevel(REPUTATION_MAX, 0),
		);
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: REPUTATION_MAX }),
				fc.integer({ min: 0, max: REPUTATION_MAX }),
				fc.integer({ min: 0, max: 400 }),
				fc.integer({ min: 0, max: 400 }),
				(a, b, wa, wb) => {
					const [low, high] = a < b ? [a, b] : [b, a];
					const [few, many] = wa < wb ? [wa, wb] : [wb, wa];
					expect(maxOfferLevel(high, few)).toBeGreaterThanOrEqual(
						maxOfferLevel(low, few),
					);
					expect(maxOfferLevel(high, many)).toBeLessThanOrEqual(
						maxOfferLevel(high, few),
					);
				},
			),
		);
	});

	it("still has offers at the top reputation after a long wait", () => {
		const waited = Array.from(
			{ length: 40 },
			(_, seed) =>
				preseasonOffers(context({ seed, waitedDays: 10_000, current: null }))
					.length,
		);
		expect(waited.reduce(max)).toBeGreaterThan(0);
	});
});

describe("who is offered (O8)", () => {
	it("never offers the current club or the one that just sacked the user", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				for (const offer of preseasonOffers(
					context({ seed, current: "t5", previous: "t6" }),
				))
					expect(["t5", "t6"]).not.toContain(offer.team);
			}),
		);
	});

	it("reaches any region of the content", () => {
		const regions = new Set<string>();
		for (let seed = 0; seed < 80; seed++)
			for (const offer of preseasonOffers(context({ seed })))
				regions.add(offer.region);
		expect(regions).toEqual(new Set(["eu", "kr"]));
	});

	it("gives nothing with a single club that is the current one", () => {
		const one = offerClubs([{ id: "solo", region: "eu", rank: 1 }]);
		expect(preseasonOffers(context({ clubs: one, current: "solo" }))).toEqual(
			[],
		);
	});
});

describe("the working language of another region (O14)", () => {
	const offersAcross = (region: string | null) =>
		Array.from({ length: 80 }, (_, seed) =>
			preseasonOffers(context({ seed, region })),
		).flat();

	it("carries the language and a penalty in another region", () => {
		const foreign = offersAcross("eu").filter(({ region }) => region === "kr");
		expect(foreign.length).toBeGreaterThan(0);
		for (const offer of foreign) {
			expect(offer.language).toBe("kr");
			expect(offer.languagePenalty).toBe(true);
		}
	});

	it("has no penalty in the user's own region", () => {
		const own = offersAcross("eu").filter(({ region }) => region === "eu");
		expect(own.length).toBeGreaterThan(0);
		for (const offer of own) {
			expect(offer.language).toBe("eu");
			expect(offer.languagePenalty).toBe(false);
		}
	});
});

describe("a second division offer (O15)", () => {
	const second = offerClubs(
		Array.from({ length: 8 }, (_, index) => ({
			id: `s${index + 1}`,
			region: "eu",
			rank: index + 1,
			division: 2 as const,
		})),
	);
	const offersOf = (promotion: boolean) =>
		Array.from({ length: 40 }, (_, seed) =>
			preseasonOffers(
				context({ seed, clubs: second, current: "x", promotion }),
			),
		).flat();

	it("has a way up only with promotions on", () => {
		const on = offersOf(true);
		expect(on.length).toBeGreaterThan(0);
		expect(on.every(({ promotion }) => promotion)).toBe(true);
	});

	it("stays in its league with franchises", () => {
		const off = offersOf(false);
		expect(off.length).toBeGreaterThan(0);
		expect(off.every(({ promotion }) => !promotion)).toBe(true);
	});

	it("has no way up for a first division club", () => {
		const first = preseasonOffers(context({ promotion: true }));
		expect(first.every(({ promotion }) => !promotion)).toBe(true);
	});
});

describe("the offer itself (O9)", () => {
	it("carries its id, team, expiry and kind", () => {
		const offer = preseasonOffers(
			context({ seed: 3, current: null }),
		)[0] as ReturnType<typeof preseasonOffers>[number];
		expect(offer).toBeDefined();
		expect(offer.offerId).toEqual(expect.any(String));
		expect(offer.expires).toBeGreaterThan(0);
		expect(offer.kind).toBe("preseason");
		expect(receivedFact(offer)).toEqual({
			type: "career.offerReceived",
			offerId: offer.offerId,
			team: offer.team,
			expires: offer.expires,
			kind: "preseason",
		});
	});

	it("gives one offer per club, also against the open ones", async () => {
		await fc.assert(
			fc.property(seeds, (seed) => {
				const offers = preseasonOffers(context({ seed }));
				expect(new Set(offers.map(({ team }) => team)).size).toBe(
					offers.length,
				);
				const open: OpenOffer[] = [
					{ offerId: "x", team: "t1", expires: 99, kind: "vacancy" },
				];
				for (const offer of preseasonOffers(context({ seed, open })))
					expect(offer.team).not.toBe("t1");
				expect(
					vacancyOffers({
						...context({ seed, open }),
						vacancies: ["t1", "t1"],
					}),
				).toEqual([]);
			}),
		);
	});

	it("never repeats a club in a vacancy list", () => {
		const offers = vacancyOffers({ ...context(), vacancies: ["t2", "t2"] });
		expect(offers.length).toBeLessThanOrEqual(1);
	});
});

describe("expiry (O11)", () => {
	const open: OpenOffer[] = [
		{ offerId: "a", team: "t1", expires: 10, kind: "preseason" },
		{ offerId: "b", team: "t2", expires: 12, kind: "vacancy" },
	];

	// The career's state takes them off the list (`club-change.test.ts`).
	it("expires an offer on its day", () => {
		expect(expiredFacts(open, 10)).toEqual([
			{ type: "career.offerExpired", offerId: "a" },
		]);
	});

	it("keeps the offers that have not reached their day", () => {
		expect(expiredFacts(open, 9)).toEqual([]);
	});
});

describe("ignoring offers with a club (C6)", () => {
	const open: OpenOffer[] = [
		{ offerId: "a", team: "t1", expires: 10, kind: "preseason" },
	];

	it("does not stop at them while the user has a club", () => {
		expect(offersToAnswer(open, true)).toEqual([]);
	});

	it("stops at them without a club", () => {
		expect(offersToAnswer(open, false)).toEqual(open);
	});

	it("lets an offer that expires before the next stop go", () => {
		expect(expiredFacts(open, 11)).toEqual([
			{ type: "career.offerExpired", offerId: "a" },
		]);
		expect(offersToAnswer(open, true)).toEqual([]);
	});
});
