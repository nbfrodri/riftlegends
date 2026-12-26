import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
	CareerHistory,
	CareerPlayerCareer,
	CareerPlayerHonours,
	CareerTeamHistory,
	CareerTitles,
	RealHonours,
	SeriesSummary,
} from "@rift-legends/contracts";
import { CONTENT_VERSION, packagedDraftContent } from "@rift-legends/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shortLeague } from "../../../../packages/core/career/career.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	player as playerOf,
} from "./career.fixtures";

// Plan 27, H1 to H7 (#1722): the history of a career, answered from its file.

const { folder, host } = careerFolder();
afterEach(() => vi.restoreAllMocks());

const old = { name: "Old Forge", id: "forge" };
const honours: RealHonours = {
	competitions: [
		{ year: 2024, event: "league", name: "LCK 2024 Spring", champion: old },
		{
			year: 2025,
			event: "worlds",
			name: "Worlds 2025",
			champion: { name: "Gone", id: "gone" },
			runnerUp: old,
		},
		// Of the career's first season, which is played: left out (D4).
		{ year: 2026, event: "msi", name: "MSI 2026", champion: old },
	],
	players: [
		{
			player: "forge-mid",
			titles: [0, 2],
			lostFinals: [1],
			awards: [
				[0, "finalsMvp"],
				[0, "allPro1"],
			],
			starterYears: [2023, 2024, 2025, 2026],
		},
	],
};
const withHonours = () => ({
	content: packagedDraftContent,
	match: shortLeague(4),
	version: CONTENT_VERSION,
	honours,
});

const titles = (game: Client) =>
	game.query("career.titles", {}) as unknown as CareerTitles;
const history = (game: Client, year: number) =>
	game.query("career.history", { year }) as unknown as CareerHistory;
const careerOf = (game: Client, player: string) =>
	game.query("career.playerCareer", {
		player,
	}) as unknown as CareerPlayerCareer;
const teamOf = (game: Client, team: string) =>
	game.query("career.teamHistory", { team }) as unknown as CareerTeamHistory;

/** A career at the end of its first season, with real years before it. */
function finished() {
	const core = host({ fictional: withHonours });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	const play = playerOf(forge.team);
	while (play.step(game));
	return { core, game, id };
}
/** Everything the three queries give of what the year touched. */
const everything = (game: Client, year: number) => ({
	titles: titles(game).titles.filter((title) => title.year <= year),
	history: history(game, year),
});

describe("career.history and career.titles", () => {
	it("H1: tell each split of the year, with its final, squad and awards", () => {
		const { game } = finished();
		const { splits, allPro, inPlay, real } = history(game, 2026);
		expect(real).toBe(false);
		expect(inPlay).toEqual([]);
		expect(splits.length).toBeGreaterThan(1);
		expect(new Set(splits.map(({ split }) => split)).size).toBe(splits.length);
		const won = splits.filter(({ champion }) => champion);
		// The wall says the same, in short.
		expect(titles(game).titles.filter(({ year }) => year === 2026)).toEqual(
			won.map(({ year, event, tournament, competition, ...split }) => ({
				...{ year, event, tournament, competition },
				split: split.split,
				champion: split.champion,
				runnerUp: split.runnerUp,
				score: split.score,
			})),
		);
		for (const split of won) {
			const team = split.champion?.club ?? "";
			expect(split.places[0]).toEqual({ team, from: 1, to: 1 });
			expect(split.lineup.map(({ role }) => role)).toEqual([
				"top",
				"jungle",
				"mid",
				"bot",
				"support",
			]);
			expect(split.lineup.every(({ id }) => id.startsWith(team))).toBe(true);
			expect(split.coach?.handle).toBeTruthy();
			expect(split.mvp?.best).toBeGreaterThan(0);
			// H5: the final opens and says the same.
			const series = split.final?.series ?? "";
			const summary = game.query("season.seriesSummary", {
				series,
				season: 2026,
			}) as unknown as SeriesSummary;
			expect(split.finalMvp?.line).toEqual(summary.mvp);
			expect(split.finalMvp?.id).toBe(summary.mvp?.player);
			expect(split.score?.[0]).toBeGreaterThan(split.score?.[1] ?? 9);
		}
		expect(allPro).toHaveLength(1);
		expect(allPro[0]?.teams).toHaveLength(3);
		expect(allPro[0]?.teams[0]?.[0]).toMatchObject({
			role: "top",
			handle: expect.any(String),
		});
	});

	it("give the real years only their champions, and reject the others", () => {
		const { game } = finished();
		const wall = titles(game);
		expect(wall).toMatchObject({ firstSeason: 2026, season: 2026 });
		expect(wall.titles.slice(0, 2)).toEqual([
			{
				year: 2024,
				event: "league",
				tournament: "LCK",
				competition: "LCK 2024 Spring",
				split: null,
				champion: { team: "Old Forge", club: "forge" },
				runnerUp: null,
				score: null,
			},
			expect.objectContaining({
				competition: "Worlds 2025",
				runnerUp: { team: "Old Forge", club: "forge" },
			}),
		]);
		const handle = careerOf(game, "forge-mid").player.handle;
		expect(history(game, 2024)).toMatchObject({
			real: true,
			splits: [
				{
					competition: "LCK 2024 Spring",
					lineup: [{ id: "forge-mid", handle, role: "mid", games: null }],
					finalMvp: { id: "forge-mid", line: null },
					coach: null,
					final: null,
					places: [],
				},
			],
		});
		for (const year of [2010, 2027])
			expect(game.ask("career.history", { year })).toMatchObject({
				ok: false,
				error: { code: "unknown-year" },
			});
	});

	it("say what is still in play, and nothing of a split before it ends", () => {
		const game = client(host({ fictional: withHonours }));
		game.send("career.create", forge);
		const { splits, inPlay, allPro } = history(game, 2026);
		expect({ splits, allPro }).toEqual({ splits: [], allPro: [] });
		expect(inPlay).toEqual(titles(game).inPlay);
		expect(inPlay[0]).toMatchObject({
			event: "league",
			startDay: expect.any(Number),
		});
		expect(inPlay[0]?.splits.length).toBeGreaterThan(1);
	});

	it("are the same with the season closed, and after reopening (P10)", () => {
		const { core, game, id } = finished();
		const before = everything(game, 2026);
		game.send("career.nextSeason", {});
		expect(everything(game, 2026)).toEqual(before);
		expect(history(game, 2027).splits).toEqual([]);
		core.close();
		const again = client(host({ packaged: false }));
		again.send("career.load", { id });
		expect(everything(again, 2026)).toEqual(before);
	});
});

describe("career.playerCareer", () => {
	it("H2: tells his years, the real ones apart, and adds up his games", () => {
		const { game } = finished();
		const told = careerOf(game, "forge-mid");
		expect(told.years.map(({ year, real }) => [year, real])).toEqual([
			[2023, true],
			[2024, true],
			[2025, true],
			[2026, false],
		]);
		const [, spring, worlds, own] = told.years;
		expect(spring).toMatchObject({
			clubs: [{ team: "Old Forge", club: "forge" }],
			titles: [{ competition: "LCK 2024 Spring", rival: null }],
			awards: [{ award: "finalsMvp" }, { award: "allPro1" }],
			games: null,
		});
		expect(worlds?.lostFinals).toEqual([
			expect.objectContaining({
				team: "Old Forge",
				rival: { team: "Gone", club: "gone" },
			}),
		]);
		expect(own?.mates.map(({ role }) => role)).toEqual([
			"top",
			"jungle",
			"bot",
			"support",
		]);
		expect(own?.place?.from).toBeGreaterThan(0);
		expect(own?.coach?.handle).toBeTruthy();
		expect(told.retired).toBeNull();
		const records = game.query("career.playerRecords", {
			players: ["forge-mid"],
		}) as unknown as { won: number; lost: number }[];
		const wins = records.reduce((sum, { won }) => sum + won, 0);
		const games = records.reduce((sum, { won, lost }) => sum + won + lost, 0);
		expect(told.totals).toMatchObject({ games, wins });
		expect(own?.games).toBe(games);
		expect(own?.rating).toBeGreaterThan(0);
		expect(told.spans.at(-1)).toMatchObject({ club: "forge", to: 2026 });
	});

	it("counts every split won, while the card and the economy keep one a year", () => {
		const { game } = finished();
		const { splits } = history(game, 2026);
		for (const { champion, lineup, competition } of splits) {
			const id = lineup[0]?.id;
			if (!champion || !id) continue;
			const { titles: own = [] } = careerOf(game, id).years.at(-1) ?? {};
			expect(own.map(({ split }) => split)).toEqual(
				splits
					.filter((other) => other.champion?.club === champion.club)
					.map(({ split }) => split),
			);
			const past = game.query("career.playerHonours", {
				player: id,
			}) as unknown as CareerPlayerHonours;
			expect(
				past.career.titles.filter((title) => title.competition === competition)
					.length,
			).toBeLessThanOrEqual(1);
		}
	});

	it("H7: before a career, only the real honours of the content", () => {
		const game = client(host({ fictional: withHonours }));
		const told = game.query("career.playerCareer", {
			player: "forge-mid",
			content: "fictional",
		}) as unknown as CareerPlayerCareer;
		// The season the content was made in counts here.
		expect(told.years.map(({ year }) => year)).toEqual([
			2023, 2024, 2025, 2026,
		]);
		expect(told.years.at(-1)?.titles).toHaveLength(1);
		expect(told.totals.games).toBe(0);
		expect(game.query("career.titles", {})).toBeNull();
		expect(game.query("career.history", { year: 2025 })).toBeNull();
		expect(game.query("career.teamHistory", { team: "forge" })).toBeNull();
		const nobody = { player: "nobody", content: "fictional" };
		expect(game.query("career.playerCareer", nobody)).toMatchObject({
			years: [],
		});
	});
});

describe("career.teamHistory", () => {
	it("H3: tells the places, titles and coaches of a club year by year", () => {
		const { game } = finished();
		const { splits } = history(game, 2026);
		const last = splits.filter(({ champion }) => champion).at(-1);
		const winner = last?.champion?.club ?? "";
		const second = last?.runnerUp?.club ?? "";
		const [won, lost] = [teamOf(game, winner), teamOf(game, second)];
		const year = won.years.at(-1);
		expect(year).toMatchObject({ year: 2026, real: false });
		expect(year?.place).toEqual({ from: 1, to: 1 });
		expect(year?.titles.at(-1)).toMatchObject({
			split: last?.split,
			rival: { club: second },
		});
		expect(year?.five).toHaveLength(5);
		expect(lost.years.at(-1)?.lostFinals.at(-1)?.rival?.club).toBe(winner);
		expect(won.coaches).toEqual([{ ...last?.coach, from: 2026, to: 2026 }]);
		expect(won.best).toContain(2026);

		const own = teamOf(game, "forge");
		expect(own.years.map(({ year }) => year)).toEqual([2024, 2025, 2026]);
		expect(own.years[0]).toMatchObject({
			real: true,
			place: null,
			coach: null,
			five: [],
			titles: [{ team: "Old Forge" }],
		});
		expect(teamOf(game, "nobody")).toMatchObject({
			years: [],
			coaches: [],
			best: [],
		});
	});
});

it("H4: a broken row of another year or player is not read", () => {
	const { core, game, id } = finished();
	const before = {
		...everything(game, 2026).history,
		player: careerOf(game, "forge-mid"),
		team: teamOf(game, "forge"),
	};
	core.close();
	const db = new DatabaseSync(join(folder(), `${id}.sqlite`));
	db.exec(`INSERT INTO projections_honours VALUES (2030,'bad','x',0,'{');
		INSERT INTO projections_titles
			VALUES (2030,'bad','','s','x',0,0,NULL,NULL,'{')`);
	db.close();
	const again = client(host({ packaged: false }));
	again.send("career.load", { id });
	expect({
		...history(again, 2026),
		player: careerOf(again, "forge-mid"),
		team: teamOf(again, "forge"),
	}).toEqual(before);
});
