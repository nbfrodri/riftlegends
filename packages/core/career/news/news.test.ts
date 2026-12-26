import { type NewsItem, newsSeasonView } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import {
	MSI_FINAL,
	realMsi,
	resultsOf,
	seasonGraph,
} from "../../competition/region-seats.fixtures";
import { careerNewsSeason } from "./index";
import { fileOf, inPositions, newsOf, openCareer } from "./news.fixtures";
import type { NewsFile } from "./read";

// Plan 22 (#2043), N1 to N3: what each class tells, over facts written by hand.

const { career: opened, facts: opening } = openCareer();
const YEAR = 2026;
const LEAGUE = "rift-league";
/** The career once its season is over, so that every week is. */
const over = (() => {
	const { season } = opened.season;
	if (!season) throw new Error("no season");
	const stages = new Map();
	const done = { ...season, stages, calendar: [] };
	return { ...opened, season: { ...opened.season, season: done } };
})();
const closing = {
	type: "season.created",
	year: YEAR + 1,
	competitions: [],
	teams: [],
};

/** The news of the week of day 11 with `told` in it, and the next one empty. */
function week(
	told: readonly object[],
	{
		career = opened,
		file = (facts: NewsFile) => facts,
		before = [] as readonly object[],
	} = {},
) {
	const facts = inPositions([
		...opening,
		...before,
		...(told as { type: string }[]),
		closing,
	] as never);
	const news = newsOf(career, file(fileOf(facts)), { year: YEAR, week: 2 });
	if (!news) throw new Error("the week is not over");
	return { ...news, first: opening.length + before.length };
}
const brief = ({ template, values, importance, closeness }: NewsItem) => ({
	template,
	values,
	importance,
	closeness,
});
const itemsOf = (...args: Parameters<typeof week>) =>
	week(...args).items.map(brief);

const moved = (player: string, change: object) => ({
	type: "market.transferred",
	day: 11,
	player,
	from: "shoal",
	to: "breakwater",
	fee: 0,
	...change,
});
const series = (
	teams: [string, string],
	score: [number, number],
	day = 11,
) => ({
	type: "competition.seriesRecorded",
	competition: LEAGUE,
	stage: "regular",
	day,
	round: 0,
	teams,
	score,
	winner: score[0] > score[1] ? teams[0] : teams[1],
	tiebreaker: false,
});
const managerOf = (club: string) => {
	const manager = opened.managers.find(({ team }) => team === club);
	if (!manager) throw new Error(`${club} has no manager`);
	return { id: manager.id, nick: manager.nick };
};

describe("each class of news, from its fact (N1)", () => {
	it("tells transfers with their fee, and more of those that cost one", () => {
		expect(
			itemsOf([
				moved("shoal-top", { fee: 500_000 }),
				moved("shoal-mid", {}),
				moved("shoal-bot", { from: null, to: "forge" }),
			]),
		).toEqual([
			{
				template: "transfer",
				values: {
					player: "shoal-top",
					club: "breakwater",
					rival: "shoal",
					fee: 500_000,
				},
				importance: 2,
				closeness: "league",
			},
			{
				template: "signing",
				values: { player: "shoal-bot", club: "forge" },
				importance: 1,
				closeness: "own",
			},
			{
				template: "transferFree",
				values: { player: "shoal-mid", club: "breakwater", rival: "shoal" },
				importance: 1,
				closeness: "league",
			},
		]);
	});

	it("tells a player whose contract ends once, not also as a transfer", () => {
		for (const [type, template] of [
			["contract.expired", "expired"],
			["contract.released", "released"],
		])
			expect(
				itemsOf([
					{ type, day: 11, player: "shoal-top", team: "shoal" },
					moved("shoal-top", { to: null }),
				]),
			).toMatchObject([
				{ template, values: { player: "shoal-top", club: "shoal" } },
			]);
	});

	it("tells of the staff only the head coach", () => {
		const signed = (person: string, role: string, from: string | null) => ({
			type: "staff.signed",
			day: 11,
			person,
			from,
			to: "shoal",
			post: { role, ...(role === "analyst" && { slot: 0 }) },
			contract: { salary: 100_000, untilSeason: YEAR + 1 },
			fee: 0,
		});
		const items = itemsOf([
			signed("coach-a", "headCoach", null),
			signed("coach-b", "analyst", null),
		]);
		expect(items.map(({ template }) => template)).toEqual(["coach"]);
	});

	it("tells a sacking and who comes as one", () => {
		const { id, nick } = managerOf("shoal");
		const hired = managerOf("breakwater");
		const day = series(["shoal", "breakwater"], [2, 0]);
		const left = {
			type: "career.managerLeft",
			manager: id,
			team: "shoal",
			reason: "sacked",
		};
		expect(itemsOf([day, left])).toMatchObject([
			{
				template: "managerSacked",
				values: { club: "shoal", manager: { id, nick } },
			},
		]);
		expect(
			itemsOf([
				day,
				left,
				{ type: "career.managerHired", manager: hired.id, team: "shoal" },
			]),
		).toMatchObject([
			{
				template: "managerRelieved",
				values: { club: "shoal", manager: { id, nick }, hired },
				importance: 2,
			},
		]);
		// Who left the career keeps no name.
		expect(itemsOf([day, { ...left, manager: "manager-99" }])).toMatchObject([
			{ template: "managerGone", values: { club: "shoal" } },
		]);
	});

	it("tells who is in danger, unless they leave the same week", () => {
		const { id, nick } = managerOf("shoal");
		const day = series(["shoal", "breakwater"], [2, 0]);
		const danger = {
			type: "career.managerInDanger",
			team: "shoal",
			manager: id,
			trust: 2700,
		};
		expect(itemsOf([day, danger])).toMatchObject([
			{ template: "danger", values: { club: "shoal", manager: { id, nick } } },
		]);
		const left = {
			type: "career.managerLeft",
			manager: id,
			team: "shoal",
			reason: "sacked",
		};
		expect(itemsOf([day, danger, left])).toMatchObject([
			{ template: "managerSacked" },
		]);
	});

	it("tells the user's own sacking of the club they leave", () => {
		expect(
			itemsOf([
				series(["shoal", "breakwater"], [2, 0]),
				{ type: "career.sacked", season: YEAR, reason: "grave" },
			]),
		).toMatchObject([
			{
				template: "youSacked",
				values: { club: "forge" },
				importance: 3,
				closeness: "own",
			},
		]);
	});

	it("tells an upset with the chance the ranking gave it", () => {
		const played = [
			series(["shoal", "breakwater"], [2, 0]),
			series(["breakwater", "sunspoke"], [2, 1]),
		];
		const withChances = (file: NewsFile): NewsFile => ({
			...file,
			newsRows: (...args) => {
				const rows = file.newsRows(...args);
				return {
					...rows,
					series: rows.series.map((row) => ({
						...row,
						expected: row.team === "shoal" ? 1830 : 2500,
					})),
				};
			},
		});
		expect(itemsOf(played, { file: withChances })).toEqual([
			{
				template: "upset",
				values: {
					club: "shoal",
					rival: "breakwater",
					competition: LEAGUE,
					percent: 18,
					score: [2, 0],
				},
				importance: 1,
				closeness: "league",
			},
		]);
	});

	it("tells the new number one of the world, not the same one again", () => {
		const table = (first: string) =>
			[first, "sunspoke", "breakwater", "harbor", "forge"].map(
				(team, index) => ({
					year: YEAR,
					week: 2,
					team,
					points: 1500 - index,
					place: index + 1,
				}),
			);
		const ledBy = (first: string, leaderBefore: string | null) => ({
			file: (file: NewsFile): NewsFile => ({
				...file,
				newsRows: (...args) => ({
					...file.newsRows(...args),
					ranking: table(first),
					leaderBefore,
				}),
			}),
		});
		const day = series(["shoal", "breakwater"], [2, 0]);
		expect(itemsOf([day], ledBy("shoal", "forge"))).toMatchObject([
			{ template: "ranking", values: { club: "shoal", rival: "forge" } },
		]);
		expect(itemsOf([day], ledBy("shoal", "shoal"))).toEqual([]);
		expect(itemsOf([day], ledBy("shoal", null))).toEqual([]);
		// The podium and the user's own.
		const row = (club: string, place: number, own = false) => ({
			...{ club, place, own },
			value: 1501 - place,
		});
		expect(week([day], ledBy("shoal", "forge")).items[0]?.figure).toEqual({
			kind: "table",
			unit: "points",
			rows: [
				row("shoal", 1),
				row("sunspoke", 2),
				row("breakwater", 3),
				row("forge", 5, true),
			],
		});
	});

	it("tells of the fans who rises, and who falls only if it is the user's", () => {
		const budget = opening.find(
			({ type }) => type === "finance.budgetSet",
		) as unknown as { clubs: { team: string }[] };
		const places: Record<string, [number, number]> = {
			forge: [2, 1],
			shoal: [1, 2],
			breakwater: [4, 3],
			sunspoke: [4, 4],
		};
		const clubs = budget.clubs.map((club) => {
			const [place, previousPlace] = places[club.team] ?? [1, 1];
			return {
				...club,
				fans: {
					place,
					previousPlace,
					parts: { result: 0, titles: 0, rivals: 0, squad: 0, balance: 0 },
				},
			};
		});
		const items = itemsOf([
			moved("shoal-top", {}),
			{ type: "finance.budgetSet", season: YEAR, clubs },
		]).filter(({ template }) => template.startsWith("fans"));
		expect(items).toMatchObject([
			{ template: "fansDown", values: { club: "forge", place: 2 } },
			{ template: "fansUp", values: { club: "shoal", place: 1 } },
		]);
	});

	it("tells each new star and legend of the preseason", () => {
		const items = itemsOf([
			moved("shoal-top", {}),
			{
				type: "career.playersAcclaimed",
				players: [
					{ player: "shoal-mid", team: "shoal", level: "star" },
					{ player: "sunspoke-mid", team: "sunspoke", level: "legend" },
				],
			},
		]);
		expect(
			items.map(({ template, importance }) => [template, importance]),
		).toEqual([
			["legend", 3],
			["star", 2],
			["transferFree", 1],
		]);
	});

	it("tells the leagues the MSI gives one more place at Worlds", () => {
		const graph = seasonGraph();
		const { season } = opened.season;
		if (!season) throw new Error("no season");
		const career = {
			...opened,
			season: { ...opened.season, season: { ...season, graph } },
		};
		const msi = realMsi();
		const standings = resultsOf(graph, msi)
			.get(MSI_FINAL)
			?.standings.rows.map((row) => ({
				...row,
				explanation: { criterion: "none", tied: [], values: {} },
			}));
		const [item, ...rest] = week(
			[
				moved("shoal-top", {}),
				{
					type: "competition.stageFinished",
					competition: "msi",
					stage: "bracket",
					standings,
				},
			],
			{ career },
		).items.filter((told) => told.class === "places");
		expect(rest).toEqual([]);
		expect(item?.values.competition).toBe("worlds");
		const { leagues = [] } = item?.values ?? {};
		expect(leagues).toHaveLength(2);
		// The champion won the first one for its league.
		expect(item?.figure).toEqual({
			kind: "places",
			leagues: leagues.map((league) => ({
				league,
				club: msi.find((id) => graph.teams.get(id)?.competition === league),
			})),
		});
	});
});

describe("what the screen draws of an item", () => {
	it("is a series with the best player of each club", () => {
		const line = (player: string, club: string, rating: number) => ({
			...{ player, team: club, rating, champion: "x" },
			...{ kills: 0, deaths: 0, assists: 0, gold: 0, participation: 0 },
		});
		const played = [
			series(["shoal", "breakwater"], [2, 0]),
			series(["breakwater", "sunspoke"], [2, 1]),
		];
		const withGames = (file: NewsFile): NewsFile => ({
			...file,
			newsRows: (...args) => {
				const rows = file.newsRows(...args);
				return {
					...rows,
					series: rows.series
						.filter(({ team }) => team === "shoal")
						.map((row) => ({ ...row, expected: 1830 })),
				};
			},
			newsGames: (position, count) => {
				expect(count).toBe(2);
				return [1, 2].map((game) => ({
					type: "match.ended",
					position: position - game,
					players: [
						line("shoal-top", "shoal", 60),
						line("shoal-mid", "shoal", game === 1 ? 90 : 50),
						line("breakwater-bot", "breakwater", 40),
						line("breakwater-mid", "breakwater", 30),
					],
				}));
			},
		});
		expect(week(played, { file: withGames }).items[0]?.figure).toEqual({
			kind: "series",
			sides: [
				{ club: "shoal", player: "shoal-mid", games: 2 },
				{ club: "breakwater", player: "breakwater-bot", games: 0 },
			],
			chance: 1830,
		});
	});

	it("says until when someone signs, once the fact does", () => {
		const { items } = week([moved("shoal-top", { untilSeason: 2028 })]);
		expect(items[0]?.figure).toMatchObject({ kind: "move", until: 2028 });
	});
});

describe("the line of a season", () => {
	it("weighs each week that is over by what it told", () => {
		const facts = inPositions([
			...opening,
			moved("shoal-top", { fee: 1 }),
			moved("shoal-mid", {}),
			series(["shoal", "breakwater"], [2, 0], 25),
		] as never);
		const file = fileOf(facts);
		const season = newsSeasonView.parse(careerNewsSeason(over, file));
		expect(season).toEqual({
			year: YEAR,
			weeks: [
				{ week: 0, monday: -3, weight: 0 },
				{ week: 2, monday: 11, weight: 3 },
				{ week: 4, monday: 25, weight: 0 },
			],
		});
		expect(careerNewsSeason(over, file, YEAR + 5)).toBeNull();
	});

	it("reads again only the last week, the one that may still grow", () => {
		const read: number[] = [];
		const file = fileOf(
			inPositions([
				...opening,
				moved("shoal-top", {}),
				moved("shoal-mid", { day: 18 }),
			] as never),
		);
		const counted: NewsFile = {
			...file,
			newsRows: (week, ...rest) => {
				read.push(week.week);
				return file.newsRows(week, ...rest);
			},
		};
		const first = careerNewsSeason(over, counted);
		expect(read).toEqual([0, 2, 3]);
		expect(careerNewsSeason(over, counted)).toEqual(first);
		expect(read).toEqual([0, 2, 3, 3]);
	});
});

describe("a week of news", () => {
	it("gives each item its id, day, people and clubs, the same every time (C1)", () => {
		const told = [
			moved("shoal-top", { fee: 1 }),
			series(["shoal", "breakwater"], [2, 0], 13),
			{
				type: "career.managerInDanger",
				team: "sunspoke",
				manager: managerOf("sunspoke").id,
				trust: 2700,
			},
		];
		const { items, first } = week(told);
		expect(items).toMatchObject([
			{
				id: `transfer:${first}`,
				day: 11,
				people: [{ kind: "player", id: "shoal-top" }],
				clubs: ["breakwater", "shoal"],
				link: { to: "player", player: "shoal-top" },
				// Its fact is of a time when it did not say until when.
				figure: { kind: "move", from: "shoal", to: "breakwater", until: null },
			},
			{
				id: `danger:${first + 2}:sunspoke`,
				// The fact has none: it is that of the last series.
				day: 13,
				people: [{ kind: "manager", id: managerOf("sunspoke").id }],
				clubs: ["sunspoke"],
				link: { to: "team", team: "sunspoke" },
				figure: { kind: "trust", club: "sunspoke", share: 2700 },
			},
		]);
		expect(week(told).items).toEqual(items);
	});

	it("skips facts that this version does not understand", () => {
		expect(
			itemsOf([
				moved("shoal-top", { price: 3 }),
				{ type: "contract.expired", day: 11 },
				moved("shoal-mid", {}),
			]),
		).toMatchObject([{ values: { player: "shoal-mid" } }]);
	});

	it("tells Home only what is about the user, in the last week (D3)", () => {
		const news = (...told: object[]) =>
			newsOf(over, fileOf(inPositions([...opening, ...told] as never)));
		const mine = moved("shoal-top", { to: "forge" });
		const other = moved("shoal-mid", { fee: 900_000 });
		const item = news(other, mine)?.items.find(
			({ values }) => values.club === "forge",
		);
		expect(item).toBeDefined();
		expect(news(other, mine)?.notice).toBe(item?.id);
		expect(news(other)?.notice).toBeNull();
		const later = { ...mine, day: 20 };
		const past = newsOf(
			over,
			fileOf(inPositions([...opening, mine, later] as never)),
			{ year: YEAR, week: 2 },
		);
		expect(past?.items).toHaveLength(1);
		expect(past?.notice).toBeNull();
	});

	it("is out once its Sunday is over", () => {
		const facts = inPositions([...opening, moved("shoal-top", {})] as never);
		const at = { year: YEAR, week: 2 };
		// The career is still in January's first days.
		expect(newsOf(opened, fileOf(facts), at)).toBeNull();
		expect(newsOf(over, fileOf(facts), at)?.items).toHaveLength(1);
		expect(newsOf(over, fileOf(facts), { year: YEAR, week: 9 })).toBeNull();
	});
});
