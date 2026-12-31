import { describe, expect, it } from "vitest";
import {
	MSI_FINAL,
	realMsi,
	resultsOf,
	seasonGraph,
} from "../../competition/region-seats.fixtures";
import { noticeOf } from "./index";
import {
	ended,
	fileOf,
	inPositions,
	itemsOf,
	LEAGUE,
	managerOf,
	moved,
	newsOf,
	opened,
	opening,
	over,
	series,
	week,
	withTitles,
	YEAR,
} from "./news.fixtures";
import { type NewsFile, readWeek } from "./read";

// Plan 22 (#2043), N1 to N3: what each class tells, over facts written by hand.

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

	it("tells of a player who moves twice only where he ends (N3)", () => {
		const left = (type: string, team: string) => ({
			...{ type, day: 11, player: "shoal-top", team },
		});
		const last = (...facts: object[]) => itemsOf(facts);
		const signs = moved("shoal-top", { from: null, to: "sunspoke", day: 13 });
		// Who signs after leaving a club comes from it, even the same day.
		for (const type of ["contract.expired", "contract.released"])
			for (const day of [11, 13])
				expect(last(left(type, "shoal"), { ...signs, day })).toMatchObject([
					{
						template: "transferFree",
						values: { player: "shoal-top", club: "sunspoke", rival: "shoal" },
					},
				]);
		// The user's club loses him, so it is still about the user.
		expect(last(left("contract.expired", "forge"), signs)).toMatchObject([
			{ values: { club: "sunspoke", rival: "forge" }, closeness: "own" },
		]);
		// He is back in the club he left.
		expect(last(left("contract.expired", "sunspoke"), signs)).toMatchObject([
			{ template: "signing", values: { club: "sunspoke" } },
		]);
		// A free move after a paid one, and a club that lets him go.
		const paid = moved("shoal-top", { fee: 900_000 });
		const free = { from: "breakwater", to: "sunspoke", day: 13 };
		expect(last(paid, moved("shoal-top", free))).toMatchObject([
			{
				template: "transferFree",
				values: { club: "sunspoke", rival: "breakwater" },
			},
		]);
		expect(last(paid, left("contract.released", "breakwater"))).toMatchObject([
			{ template: "released", values: { club: "breakwater" } },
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
			nextMissSacks: false,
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

	it("says when the next miss alone sacks who is in danger", () => {
		const { id, nick } = managerOf("shoal");
		const danger = (manager: string, nextMissSacks: boolean) => ({
			type: "career.managerInDanger",
			...{ team: "shoal", manager, trust: 1000, nextMissSacks },
		});
		const day = series(["shoal", "breakwater"], [2, 0]);
		const templateOf = (fact: object) => itemsOf([day, fact])[0]?.template;
		expect(itemsOf([day, danger(id, true)])).toMatchObject([
			{
				template: "dangerNext",
				values: { club: "shoal", manager: { id, nick } },
			},
		]);
		expect(templateOf(danger(id, false))).toBe("danger");
		expect(templateOf(danger("manager-99", true))).toBe("dangerNextUnnamed");
		expect(templateOf(danger("manager-99", false))).toBe("dangerUnnamed");
	});

	it("tells only of the user the club they take, whoever it had", () => {
		const day = series(["shoal", "breakwater"], [2, 0]);
		const left = (reason: string) => ({
			type: "career.managerLeft",
			...{ manager: managerOf("shoal").id, team: "shoal", reason },
		});
		const joined = {
			type: "career.offerAccepted",
			...{ offerId: "offer-1", from: "forge", to: "shoal" },
		};
		for (const reason of ["sacked", "replaced"])
			expect(itemsOf([day, left(reason), joined])).toMatchObject([
				{ template: "youJoined", values: { club: "shoal" }, closeness: "own" },
			]);
		// Whom the user replaced is never a sacking.
		expect(itemsOf([day, left("replaced")])).toEqual([]);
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

	it("dates what opens a season on the day it opens, before 1 January", () => {
		const rested = { type: "career.dayReached", day: -45 };
		const dates = (...told: readonly object[]) => {
			const rows = { series: [], ranking: [], leaderBefore: null };
			const file = fileOf(inPositions(opening));
			return readWeek(
				opened,
				{
					...file,
					newsRows: () => ({ ...rows, facts: inPositions(told as never) }),
				},
				{ year: YEAR, week: 0, position: 0, end: undefined },
				[],
			)
				.facts("career.playersAcclaimed", "career.dayReached")
				.map(({ day }) => day);
		};
		const star = { player: "forge-mid", team: "forge", level: "star" };
		const acclaimed = { type: "career.playersAcclaimed", players: [star] };
		expect(dates(rested, acclaimed)).toEqual([-45, -45]);
		expect(dates(rested, { ...rested, day: -1 }, acclaimed)).toEqual([
			-45, -1, -1,
		]);
		// The first season has no offseason: it opens on 1 January.
		expect(dates(acclaimed)).toEqual([0]);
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
				nextMissSacks: false,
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

	it("tells each item in the variant of its fact", () => {
		const { items } = week([moved("shoal-top", {}), moved("shoal-mid", {})]);
		const variants = items.map(({ id, variant }) => [
			Number(id.split(":")[1]) % 2,
			variant,
		]);
		expect(variants).toHaveLength(2);
		for (const [parity, variant] of variants) expect(variant).toBe(parity);
		expect(new Set(variants.map(([, variant]) => variant)).size).toBe(2);
	});

	it("tells a title the week it is won, not the next one", () => {
		const { length } = opening;
		const { items } = week([moved("shoal-top", {}), ended], {
			before: [series(["shoal", "breakwater"], [2, 0], 5), ended],
			file: withTitles([
				[length + 1, "breakwater"],
				[length + 3, "shoal"],
			]),
		});
		const titles = items.filter((told) => told.class === "title");
		expect(titles.map(({ values }) => values.club)).toEqual(["shoal"]);
	});

	it("tells a split won with its name, and the year's title without it (#2234)", () => {
		const { length } = opening;
		const final = series(["shoal", "breakwater"], [3, 1]);
		const told = (split?: string) =>
			week([final, ended], {
				file: withTitles([[length + 1, "shoal", split]]),
			}).items.filter((item) => item.class === "title");
		const values = {
			...{ club: "shoal", rival: "breakwater", player: "shoal-mid" },
			...{ competition: LEAGUE, score: [3, 1] },
		};
		const drawn = {
			...{ importance: 2, closeness: "league" },
			figure: { kind: "series", sides: [{ club: "shoal" }, {}] },
		};
		expect(told("winter")).toMatchObject([
			{ ...drawn, template: "titleSplitMvp" },
		]);
		expect(told("winter")[0]?.values).toEqual({ ...values, split: "winter" });
		expect(told()).toMatchObject([{ ...drawn, template: "titleMvp" }]);
		expect(told()[0]?.values).toEqual(values);
	});

	it("gives no awards for a split that is not the last one (#2234)", () => {
		const file = withTitles([[opening.length + 1, "shoal", "winter"]]);
		const awardRows = () => {
			throw new Error("the year has not ended");
		};
		const { items } = week([moved("shoal-top", {}), ended], {
			file: (rows) => ({ ...file(rows), awardRows }),
		});
		expect(items.map(({ template }) => template)).toEqual([
			...["titleSplit", "transferFree"],
		]);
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

	it("leaves to Home's other alerts what they tell", () => {
		const items = [
			{ id: "a", class: "fans", closeness: "own", people: [] },
			{ id: "b", class: "manager", closeness: "own", people: [] },
			{ id: "c", class: "places", closeness: "own", people: [] },
			{ id: "d", class: "transfer", closeness: "own", people: [] },
		] as never[];
		expect(noticeOf(over, items)).toBe("d");
		expect(noticeOf(over, items.slice(0, 3))).toBeNull();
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
