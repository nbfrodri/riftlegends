import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { game, line, snapshot } from "./player-team-content.fixtures.ts";
import { buildPlayerTeamContent } from "./player-team-content.ts";

// Who starts for a club in the content (#2143). Alpha has three ADCs:
// Starter, Brief and Reserve.

/** A game of Alpha that `bot` played, on the given day of September. */
const played = (day: number, tournament: string, bot: string, team = "Alpha") =>
	({
		...game(day, [line(bot, { team })]),
		date: `2026-09-${String(day).padStart(2, "0")}T00:00:00.000Z`,
		tournament,
	}) satisfies RealSnapshot["games"][number];

/** The snapshot of those games, with these ADCs marked as starters. */
function marked(games: RealSnapshot["games"], starters: readonly string[]) {
	const source = snapshot(games);
	return {
		...source,
		tournaments: ["spring", "summer"].map((id, at) => ({
			id,
			name: id,
			startsOn: `2026-0${at + 1}-01`,
		})),
		seasonPlayers: source.seasonPlayers.map((row) =>
			row.team === "Alpha" && row.role === "bot"
				? { ...row, sub: !starters.includes(row.id) }
				: row,
		),
	};
}

const alphaOf = (source: RealSnapshot) => {
	const { players, teams } = buildPlayerTeamContent([source]);
	return {
		players: players.filter(({ team }) => team === "Alpha"),
		chemistry: teams.find(({ id }) => id === "Alpha")?.chemistry ?? [],
	};
};
const botsOf = (source: RealSnapshot) =>
	alphaOf(source)
		.players.filter(({ role }) => role === "bot")
		.map(({ id, sub }) => [id, sub]);

test("without a starter, whoever played more of the club's last tournament starts", () => {
	const games = [
		...[1, 2, 3, 4].map((day) => played(day, "spring", "Starter")),
		played(5, "summer", "Starter"),
		...[6, 7].map((day) => played(day, "summer", "Reserve")),
	];
	expect(botsOf(marked(games, []))).toEqual([
		["Reserve", false],
		["Starter", true],
		["Brief", true],
	]);
});

test("a tie in the last tournament is settled by the one before", () => {
	const games = [
		played(1, "spring", "Starter"),
		played(2, "summer", "Brief"),
		played(3, "summer", "Starter"),
	];
	expect(botsOf(marked(games, []))[0]).toEqual(["Starter", false]);
});

test("games for another club do not count", () => {
	const games = [
		played(1, "spring", "Brief"),
		...[2, 3, 4].map((day) => played(day, "summer", "Starter", "Beta")),
	];
	expect(botsOf(marked(games, []))[0]).toEqual(["Brief", false]);
});

test("a position other than the ADC follows the same rule, with only its own games", () => {
	const swapped = { bot: "support", support: "bot" } as const;
	const swap = <Row extends { role?: string | null | undefined }>(row: Row) =>
		row.role === "bot" || row.role === "support"
			? { ...row, role: swapped[row.role] }
			: row;
	const source = marked(
		[
			played(1, "spring", "Brief"),
			...[2, 3].map((day) => played(day, "summer", "Reserve")),
		],
		[],
	);
	const support = {
		...source,
		seasonPlayers: source.seasonPlayers.map((row) =>
			row.team === "Alpha" ? swap(row) : row,
		),
		games: [
			...source.games.map((row) => ({ ...row, lines: row.lines.map(swap) })),
			// As an ADC: they say nothing of who is the support.
			...[4, 5, 6].map((day) => played(day, "summer", "Starter")),
		],
	};
	expect(
		alphaOf(support)
			.players.filter(({ role }) => role === "support")
			.map(({ id, sub }) => [id, sub]),
	).toEqual([
		["Reserve", false],
		["Brief", true],
		["Starter", true],
	]);
});

test("a marked starter starts even if another ended the season", () => {
	const games = [played(1, "spring", "Starter"), played(2, "summer", "Brief")];
	expect(botsOf(marked(games, ["Starter"]))).toEqual([
		["Starter", false],
		["Brief", true],
		["Reserve", true],
	]);
});

test("whoever starts is the only starter, and the chemistry and the leader are the starters'", async () => {
	const bots = ["Starter", "Brief", "Reserve"];
	const season = fc.array(
		fc.record({
			tournament: fc.constantFrom("spring", "summer"),
			bot: fc.constantFrom(...bots),
			team: fc.constantFrom("Alpha", "Beta"),
		}),
		{ maxLength: 12 },
	);
	await fc.assert(
		fc.property(season, fc.subarray(bots), (rows, starters) => {
			// Without a game in the last tournament the club is not in the league.
			const games = [
				played(1, "summer", "Brief"),
				...rows.map(({ tournament, bot, team }, index) =>
					played(index + 2, tournament, bot, team),
				),
			];
			const { players, chemistry } = alphaOf(marked(games, starters));
			const five = players.filter(({ sub }) => !sub);
			const ids = five.map(({ id }) => id);
			expect(five.map(({ role }) => role)).toEqual([
				"top",
				"jungle",
				"mid",
				"bot",
				"support",
			]);
			expect(chemistry).toHaveLength(3);
			for (const { a, b } of chemistry)
				expect(ids).toEqual(expect.arrayContaining([a, b]));
			expect(players.filter(({ leader }) => leader)).toHaveLength(1);
			expect(five.some(({ leader }) => leader)).toBe(true);
		}),
	);
});
