import { describe, expect, it } from "vitest";
import { acclaimedPlayers } from "./acclaimed";
import type { Career } from "./career";
import { careerCore } from "./career.fixtures";
import type { CareerRows } from "./player-record";

// Plan 22, N1 (#2043): who became a star or a legend with the season that ends.

const { career, season } = (() => {
	const game = careerCore();
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const { career } = game.session().state;
	const season = career?.season.season;
	if (!career || !season) throw new Error("no career");
	return { career, season };
})();
const { year } = season;

const opened: Career["season"] = {
	...career.season,
	season: { ...season, year: year + 1 },
};

/** Forge's mid, who won so many Worlds the year before the career. */
const winnerOf = (worlds: number): Career => ({
	...career,
	content: {
		...career.content,
		honours: {
			competitions: Array.from({ length: worlds }, (_, index) => ({
				year: year - 1,
				event: "worlds" as const,
				name: `Worlds ${index}`,
				champion: { name: "Old", id: "old" },
			})),
			players: [
				{
					player: "forge-mid",
					titles: Array.from({ length: worlds }, (_, index) => index),
					lostFinals: [],
					awards: [],
					starterYears: [],
				},
			],
		},
	},
});

const [league = ""] = season.graph.leagues;
/** A season its mid starts and wins with Forge, or in which he hardly plays. */
const rowsOf = (won: boolean): CareerRows => ({
	honours: won
		? [{ year, competition: league, team: "forge", position: 9, mvp: null }]
		: [],
	placings: [],
	rosters: (
		[
			["shoal", 5],
			["forge", won ? 40 : 6],
		] as const
	).map(([team, games]) => ({
		year,
		competition: league,
		team,
		player: "forge-mid",
		role: "mid",
		games,
		wins: 0,
		best: 0,
	})),
	players: [],
	teams: [],
});

/** The career once the next season opens, its mid at `levels` since. */
const after = (career: Career, levels: readonly number[] = []): Career => {
	const { season: running } = opened;
	const id = "forge-mid";
	const now = levels.at(-1);
	const attributes = career.content.match.players.find(
		(player) => player.id === id,
	)?.attributes;
	if (!running || !attributes) throw new Error("no season");
	if (now === undefined) return { ...career, season: opened };
	const { content } = running.content;
	const players = content.players.map((player) =>
		player.id === id ? { ...player, level: now } : player,
	);
	return {
		...career,
		development: new Map([[id, { attributes, remainders: {}, levels }]]),
		season: {
			...opened,
			season: {
				...running,
				content: { ...running.content, content: { ...content, players } },
			},
		},
	};
};

const WORLDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** What the end of the season tells for each number of Worlds won before. */
const told = (won: boolean) =>
	WORLDS.map((worlds) =>
		acclaimedPlayers(after(winnerOf(worlds)), rowsOf(won)),
	);

describe("who the season acclaims (N1)", () => {
	it("tells each new star and legend once, with the club he played most for", () => {
		const facts = told(true).flat();
		const levels = facts.map(({ players }) => players);
		expect(levels).toContainEqual([
			{ player: "forge-mid", team: "forge", level: "legend" },
		]);
		// Most of them were already that well known, or are not yet.
		expect(facts.length).toBeLessThan(5);
		for (const { type } of facts) expect(type).toBe("career.playersAcclaimed");
	});

	it("tells who gets there with the best level of his life, once older", () => {
		const newLegends = (level: number) =>
			WORLDS.flatMap((worlds) =>
				acclaimedPlayers(after(winnerOf(worlds), [level]), rowsOf(false)),
			).flatMap(({ players }) => players);
		const [opening = 0] = career.content.content.players.flatMap(
			({ id, level }) => (id === "forge-mid" ? [level] : []),
		);
		expect(newLegends(opening)).toEqual([]);
		expect(newLegends(100)).toContainEqual({
			player: "forge-mid",
			team: "forge",
			level: "legend",
		});
	});

	it("tells nobody of a season in which he hardly played", () => {
		expect(told(false).flat()).toEqual([]);
	});
});
