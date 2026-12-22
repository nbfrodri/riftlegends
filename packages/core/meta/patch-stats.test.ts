import { describe, expect, it } from "vitest";
import { ban, ended } from "./patch.fixtures";
import { countGames, NO_GAMES, presenceIn } from "./patch-stats";

// Plan 18, §4 «Parches», step 1: what the games of a patch say of a champion.

const blue = {
	top: "Gnar",
	jungle: "Vi",
	mid: "Azir",
	bot: "Jinx",
	support: "Bard",
};
const red = {
	top: "Sion",
	jungle: "Sejuani",
	mid: "Gnar",
	bot: "Ashe",
	support: "Karma",
};

describe("the statistics of a patch", () => {
	it("counts the picks and wins of each role and the bans", () => {
		const stats = countGames(NO_GAMES, [
			ban("Poppy"),
			ban(null),
			ended(blue, red),
		]);
		expect(stats.games).toBe(1);
		expect(stats.picks.top.get("Gnar")).toEqual({ picks: 1, wins: 1 });
		expect(stats.picks.top.get("Sion")).toEqual({ picks: 1, wins: 0 });
		expect(stats.picks.mid.get("Gnar")).toBeUndefined();
		expect([...stats.bans]).toEqual([["Poppy", 1]]);
	});

	it("adds the games of every league, a command at a time", () => {
		const other = ended({ ...red, mid: "Azir" }, { ...blue, mid: "Ahri" });
		const facts = [ban("Poppy"), ended(blue, red), ban("Poppy"), other];
		const whole = countGames(NO_GAMES, facts);
		// The user's drafts come apart: the bans before their game ends.
		const parts = facts.reduce(
			(stats, fact) => countGames(stats, [fact]),
			NO_GAMES,
		);
		expect(parts).toEqual(whole);
		expect(whole.games).toBe(2);
		expect(whole.picks.mid.get("Azir")).toEqual({ picks: 2, wins: 2 });
		expect(whole.bans.get("Poppy")).toBe(2);
		expect(NO_GAMES.games).toBe(0);
		expect(NO_GAMES.bans.size).toBe(0);
	});

	it("shares the bans of a champion among its roles as its picks", () => {
		const flexed = ended(blue, { ...red, mid: "Orianna" });
		const stats = countGames(NO_GAMES, [
			flexed,
			flexed,
			ended({ ...blue, top: "Ornn" }, { ...red, mid: "Orianna" }),
			ended({ ...blue, top: "Ornn", mid: "Gnar" }, { ...red, mid: "Orianna" }),
			...Array.from({ length: 3 }, () => ban("Gnar")),
		]);
		// Two games on top, one in mid and three bans in four games.
		expect(presenceIn(stats, "Gnar", "top")).toEqual({
			picks: 2,
			wins: 2,
			contested: 4,
			presence: 10000,
		});
		expect(presenceIn(stats, "Gnar", "mid")).toEqual({
			picks: 1,
			wins: 1,
			contested: 2,
			presence: 5000,
		});
	});

	it("gives all its bans to each role of a champion nobody picks", () => {
		const stats = countGames(NO_GAMES, [
			ban("Poppy"),
			ended(blue, red),
			ended(blue, red),
		]);
		for (const role of ["top", "support"] as const)
			expect(presenceIn(stats, "Poppy", role)).toEqual({
				picks: 0,
				wins: 0,
				contested: 1,
				presence: 5000,
			});
	});

	it("gives no presence without games", () => {
		expect(presenceIn(NO_GAMES, "Azir", "mid").presence).toBe(0);
		expect(
			presenceIn(countGames(NO_GAMES, [ban("Azir")]), "Azir", "mid").presence,
		).toBe(0);
	});
});
