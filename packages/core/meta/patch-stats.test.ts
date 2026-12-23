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
		expect(stats.picks.mid.get("Sion")).toBeUndefined();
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
		const orianna = { ...red, mid: "Orianna" };
		const flexed = ended(blue, orianna);
		const without = ended({ ...blue, top: "Ornn" }, orianna);
		const stats = countGames(NO_GAMES, [
			flexed,
			flexed,
			ended({ ...blue, top: "Ornn", mid: "Gnar" }, orianna),
			...Array.from({ length: 3 }, () => [ban("Gnar"), without]).flat(),
		]);
		// Two games on top, one in mid and three bans in six games.
		expect(presenceIn(stats, "Gnar", "top")).toEqual({
			picks: 2,
			wins: 2,
			contested: 4,
			presence: 6667,
		});
		expect(presenceIn(stats, "Gnar", "mid")).toEqual({
			picks: 1,
			wins: 1,
			contested: 2,
			presence: 3333,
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

	it("counts the bans of a game when it ends", () => {
		const drafting = countGames(NO_GAMES, [
			ban("Poppy"),
			ended(blue, red),
			ban("Poppy"),
			ban("Azir"),
		]);
		expect(presenceIn(drafting, "Poppy", "top").presence).toBe(10000);
		expect(presenceIn(drafting, "Azir", "mid").presence).toBe(10000);
		expect(drafting.bans.get("Azir")).toBeUndefined();
		const over = countGames(drafting, [ended({ ...blue, mid: "Ahri" }, red)]);
		expect(over.bans.get("Poppy")).toBe(2);
		expect(presenceIn(over, "Poppy", "top").presence).toBe(10000);
		expect(presenceIn(over, "Azir", "mid").presence).toBe(10000);
	});

	it("gives no presence without games", () => {
		expect(presenceIn(NO_GAMES, "Azir", "mid").presence).toBe(0);
		const drafting = countGames(NO_GAMES, [ban("Azir")]);
		expect(presenceIn(drafting, "Azir", "mid")).toEqual({
			picks: 0,
			wins: 0,
			contested: 0,
			presence: 0,
		});
	});
});
