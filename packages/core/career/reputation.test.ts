import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Fact } from "../server/dispatcher";
import {
	maxOfferLevel,
	REPUTATION_MAX,
	reputation,
	type SeasonRecord,
} from "./reputation";
import { reputationOfFacts, seasonRecords } from "./reputation-facts";

// Plan 14 §6.2, R1 to R5: the manager's reputation is derived from the facts,
// never saved: 40 % finishing places, 30 % titles and 30 % league level.

const strong = 9000;
const weak = 2000;
const club = { level: strong, placement: 1, teams: 10 };

const record = (over: Partial<SeasonRecord> = {}): SeasonRecord => ({
	season: 2026,
	level: strong,
	placement: 1,
	teams: 10,
	titles: [],
	...over,
});

describe("reputation from the facts (R1)", () => {
	it("goes from 0 to 10,000 and gives its breakdown", () => {
		const best = reputation({
			start: club,
			seasons: [
				record({
					level: REPUTATION_MAX,
					titles: [REPUTATION_MAX, REPUTATION_MAX],
				}),
			],
		});
		const worst = reputation({
			start: club,
			seasons: [record({ level: 0, placement: 10, titles: [] })],
		});
		expect(best.value).toBe(REPUTATION_MAX);
		expect(worst.value).toBe(0);
		expect(best.parts.placements.weight).toBe(40);
		expect(best.parts.titles.weight).toBe(30);
		expect(best.parts.level.weight).toBe(30);
		expect(
			best.parts.placements.points +
				best.parts.titles.points +
				best.parts.level.points,
		).toBe(best.value);
	});

	it("counts only the last 3 seasons", () => {
		const old = record({ season: 2023, placement: 10, level: 0 });
		const recent = [2024, 2025, 2026].map((season) => record({ season }));
		const withOld = reputation({ start: club, seasons: [old, ...recent] });
		const without = reputation({ start: club, seasons: recent });
		expect(withOld).toEqual(without);
		expect(withOld.seasons).toBe(3);
	});

	it("weighs what there is with fewer than 3 seasons", () => {
		const one = reputation({ start: club, seasons: [record()] });
		const three = reputation({
			start: club,
			seasons: [2024, 2025, 2026].map((season) => record({ season })),
		});
		expect(one.seasons).toBe(1);
		expect(one.value).toBe(three.value);
	});
});

describe("starting reputation (R2)", () => {
	it("comes from the club's place and its league level before any season", () => {
		const top = reputation({ start: club, seasons: [] });
		const middle = reputation({
			start: { level: strong, placement: 5, teams: 10 },
			seasons: [],
		});
		expect(top.seasons).toBe(0);
		expect(top.value).toBeGreaterThan(middle.value);
		expect(middle.value).toBeGreaterThan(0);
	});

	it("is low and never negative for the last team of a minor league", () => {
		const last = reputation({
			start: { level: 0, placement: 10, teams: 10 },
			seasons: [],
		});
		expect(last.value).toBe(0);
		const nearly = reputation({
			start: { level: 500, placement: 10, teams: 10 },
			seasons: [],
		});
		expect(nearly.value).toBeGreaterThanOrEqual(0);
		expect(nearly.value).toBeLessThan(1000);
	});
});

let position = 0;
const fact = (type: string, body: object): Fact => ({
	type,
	position: position++,
	...body,
});
const standing = (teams: string[]) =>
	teams.map((team, index) => ({ team, rank: index + 1 }));

/** A season of `lck` (strong) and `lta` (weak) where "me" plays in `lck`. */
function season(year: number, finish: string[], title: boolean) {
	const others = ["a", "b", "c"];
	return [
		fact("season.created", {
			year,
			humanTeam: "me",
			competitions: [
				{ id: "lck", kind: "league", stages: [{ id: "split" }] },
				{ id: "lta", kind: "league", stages: [{ id: "split" }] },
				{ id: "msi", kind: "international", stages: [{ id: "bracket" }] },
			],
			teams: [
				{ id: "me", competition: "lck", rank: 1 },
				{ id: "a", competition: "lck", rank: 2 },
				{ id: "b", competition: "lta", rank: 8 },
				{ id: "c", competition: "lta", rank: 9 },
			],
		}),
		fact("match.ended", { winner: "me" }),
		fact("competition.stageFinished", {
			competition: "lta",
			stage: "split",
			standings: standing(["b", "c"]),
		}),
		fact("competition.stageFinished", {
			competition: "lck",
			stage: "split",
			standings: standing(finish),
		}),
		fact("competition.stageFinished", {
			competition: "msi",
			stage: "bracket",
			standings: standing(title ? ["me", ...others] : [...others, "me"]),
		}),
	];
}

const created = fact("career.created", { team: "me" });

describe("reputation is not saved (R3)", () => {
	it("is the same after any season when reopened from the facts", () => {
		const facts = [
			created,
			...[0, 1, 2, 3, 4].flatMap((index) =>
				season(
					2026 + index,
					index % 2 ? ["a", "me"] : ["me", "a"],
					index === 2,
				),
			),
		];
		const records = seasonRecords(facts);
		expect(records).toHaveLength(5);
		const per = 5;
		for (let seasons = 0; seasons <= 5; seasons++) {
			const prefix = facts.slice(0, 1 + seasons * per);
			expect(reputationOfFacts(prefix).value).toBe(
				reputationOfFacts([...prefix]).value,
			);
		}
		// Reopening in the middle of a season changes nothing until it ends.
		const middle = facts.slice(0, 1 + 4 * per + 2);
		expect(reputationOfFacts(middle)).toEqual(
			reputationOfFacts(facts.slice(0, 1 + 4 * per)),
		);
		expect(reputationOfFacts(facts).seasons).toBe(3);
	});

	it("reads titles, places and league levels from the facts", () => {
		const [one] = seasonRecords([created, ...season(2026, ["me", "a"], true)]);
		expect(one).toMatchObject({
			season: 2026,
			placement: 1,
			teams: 2,
		});
		expect(one?.titles).toHaveLength(2);
		expect(one?.level).toBeGreaterThan(5000);
	});
});

describe("a change of club (#1101)", () => {
	const accepted = fact("career.offerAccepted", {
		offerId: "o",
		from: "me",
		to: "a",
	});

	it("gives the season to the club the user ends it with, and its titles only", () => {
		const year = season(2026, ["me", "a"], true);
		// The offer is taken after the first game, before any stage ends.
		const facts = [created, ...year.slice(0, 2), accepted, ...year.slice(2)];
		const [one] = seasonRecords(facts);
		expect(one).toMatchObject({ season: 2026, placement: 2, teams: 2 });
		// Me won the league and MSI: none of them is A's.
		expect(one?.titles).toEqual([]);
		const [, two] = seasonRecords([
			...facts,
			...season(2027, ["a", "me"], false),
		]);
		expect(two).toMatchObject({ season: 2027, placement: 1 });
	});

	it("gives a sacked user what the club did before the sacking only", () => {
		const year = season(2026, ["me", "a"], true);
		const sacked = fact("career.sacked", { season: 2026, reason: "grave" });
		// The league ends at the fourth fact and MSI at the fifth: "me" wins both.
		const at = (n: number) => [
			created,
			...year.slice(0, n),
			sacked,
			...year.slice(n),
		];
		expect(seasonRecords(at(3))).toEqual([]);
		expect(reputationOfFacts(at(3))).toEqual(
			reputationOfFacts([created, ...year.slice(0, 3)]),
		);
		const [one, ...others] = seasonRecords(at(4));
		expect(one).toMatchObject({ season: 2026, placement: 1 });
		expect(one?.titles).toHaveLength(1);
		expect(others).toEqual([]);
		// The next season, without a club, adds nothing either.
		const next = season(2027, ["me", "a"], true);
		expect(seasonRecords([...at(4), ...next])).toEqual([one]);
		// The club taken that season is the one the user ends it with.
		expect(seasonRecords([...at(4), accepted])).toMatchObject([
			{ season: 2026, placement: 2, titles: [] },
		]);
	});

	it("starts from the club the user has in the first season", () => {
		const opened = season(2026, ["me", "a"], false).slice(0, 1);
		expect(reputationOfFacts([created, ...opened, accepted])).toEqual(
			reputationOfFacts([fact("career.created", { team: "a" }), ...opened]),
		);
	});
});

describe("offers by reputation (R4)", () => {
	it("never offers a lower club level to a higher reputation", async () => {
		await fc.assert(
			fc.property(
				fc.integer({ min: 0, max: REPUTATION_MAX }),
				fc.integer({ min: 0, max: REPUTATION_MAX }),
				(a, b) => {
					const [low, high] = a < b ? [a, b] : [b, a];
					expect(maxOfferLevel(high)).toBeGreaterThanOrEqual(
						maxOfferLevel(low),
					);
				},
			),
		);
	});

	it("has an offer ceiling at the minimum and the maximum", () => {
		expect(maxOfferLevel(0)).toBeGreaterThanOrEqual(0);
		expect(maxOfferLevel(REPUTATION_MAX)).toBeGreaterThan(maxOfferLevel(0));
	});
});

describe("league strength weighs in (R5)", () => {
	it("gives a title in a strong league more than in a weak one", () => {
		const finish = (level: number) =>
			reputation({
				start: { ...club, level },
				seasons: [record({ level, placement: 1, titles: [level] })],
			});
		expect(finish(strong).value).toBeGreaterThan(finish(weak).value);
	});

	it("gives the same place more in a strong league than in a weak one", () => {
		const place = (level: number) =>
			reputation({
				start: club,
				seasons: [record({ level, placement: 3 })],
			});
		expect(place(strong).value).toBeGreaterThan(place(weak).value);
	});
});
