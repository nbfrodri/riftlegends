import { ROLES, type Role } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import type { Game } from "./bands";
import { roleBandRows } from "./role-bands";

type Line = Game["teams"][number]["line"][Role];
type Team = Partial<Record<Role, Partial<Line>>>;

function game(...teams: Team[]): Game {
	const line = (team: Team) =>
		Object.fromEntries(
			ROLES.map((role) => [
				role,
				{
					deaths: 0,
					damageShare: 0,
					goldShare: 0,
					rating: 60,
					vision: 0,
					laneWins: 0,
					csPerMinute: 0,
					...team[role],
				},
			]),
		);
	return { teams: teams.map((team) => ({ line: line(team) })) } as Game;
}

const row = (games: Game[], prefix: string) =>
	roleBandRows(games).find((r) => r.band.startsWith(prefix));

it.each([
	[67, 20.56, true],
	[66, 20.55, false],
	[95, 24.56, true],
	[96, 24.57, false],
] as const)(
	"checks %i of 400 deaths and %f damage",
	(deaths, damageShare, holds) => {
		const games = [
			game(
				{ top: { deaths, damageShare }, bot: { deaths: 400 - deaths } },
				{ top: { damageShare } },
			),
		];
		expect(row(games, "K6 top death")?.holds).toBe(holds);
		expect(row(games, "K7 top damage")?.holds).toBe(holds);
	},
);

it.each([
	[21, 26, true],
	[21, 25.98, false],
	[24, 29, true],
	[24, 29.02, false],
	[20.42, 28, true],
	[20.41, 28, false],
	[21, 29.77, true],
	[21, 29.78, false],
] as const)("checks bot gold mean and tails at %f and %f", (a, b, holds) => {
	const games = [game({ bot: { goldShare: b } }, { bot: { goldShare: a } })];
	expect(row(games, "K7 bot gold")?.holds).toBe(holds);
});

it.each([
	[12.99, false],
	[13, true],
	[15, true],
	[15.01, false],
] as const)(
	"checks support gold %f and requires every bot ahead",
	(goldShare, holds) => {
		const support = { goldShare };
		const ahead = { support, bot: { goldShare: 20 } };
		const tie = { support, bot: { goldShare } };
		expect(row([game(ahead)], "K7 support gold share mean")?.holds).toBe(holds);
		expect(row([game(ahead)], "K7 support with")?.holds).toBe(true);
		expect(row([game(ahead, tie)], "K7 support with")?.holds).toBe(false);
	},
);

it.each([
	[56, 61, true, true],
	[55, 60, false, true],
	[64, 59, true, true],
	[65, 60, false, true],
	[56, 62, true, false],
] as const)(
	"checks ratings %i and %i separately from spread",
	(a, b, ok, spread) => {
		const games = [game({ mid: { rating: a }, jungle: { rating: b } })];
		expect(row(games, "K8 mid")?.holds).toBe(ok);
		expect(row(games, "K8 role")?.holds).toBe(spread);
	},
);

it.each([
	[28.9, 52.3, true],
	[28.89, 52.3, false],
	[28.9, 52.31, false],
	[37.08, 37.08, true],
	[37.07, 37.07, false],
	[43.52, 43.52, true],
	[43.53, 43.53, false],
] as const)("checks the vision limits for %f and %f", (a, b, holds) => {
	const games = [game({ top: { vision: a } }, { top: { vision: b } })];
	expect(row(games, "K17 top")?.holds).toBe(holds);
});

it("pairs lane winners on either side, dropping ties and median deaths", () => {
	const team = (laneWins: number, deaths: number, csPerMinute: number) => ({
		top: { laneWins, deaths, csPerMinute },
	});
	const games = [
		game(team(1, 0, 10), team(0, 3, 5)),
		game(team(1, 4, 7), team(2, 1, 8)),
		game(team(1, 2, 30), team(1, 2, 40)),
	];
	expect(row(games, "K42 top CS per minute, lane")).toMatchObject({
		measured: "9.00 / 6.00",
		holds: true,
	});
	expect(row(games, "K42 top CS per minute, under")).toMatchObject({
		measured: "9.00 / 6.00",
		holds: true,
	});
	expect(row(games, "K42 jungle CS per minute, lane")).toBeUndefined();
});

it("does not claim a farm advantage on empty samples", () => {
	expect(row([], "K42 bot")).toMatchObject({
		measured: "0.00 / 0.00",
		holds: false,
	});
	expect(row([], "K6 top death")?.measured).toBe("0.0");
});
