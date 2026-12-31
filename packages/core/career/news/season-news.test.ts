import type { NewsItem, NewsTemplate } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { series, week } from "./news.fixtures";
import { smallYear, weeksOf, yearAt } from "./small-year.fixtures";

// Plan 22 (#2234): how a split and an international are told week by week.

interface Series {
	readonly type: string;
	readonly competition: string;
	readonly stage: string;
	readonly position: number;
	readonly teams: readonly [string, string];
	readonly winner: string;
}
const played = () =>
	yearAt().facts.filter(
		({ type }) => type === "competition.seriesRecorded",
	) as unknown as Series[];
const told = (...templates: NewsTemplate[]) =>
	weeksOf(yearAt())
		.flatMap(({ items }) => items)
		.filter(({ template }) => templates.includes(template));
const positionOf = ({ id }: NewsItem) => Number(id.split(":")[1]);
const loserOf = ({ teams, winner }: Series) =>
	teams[0] === winner ? teams[1] : teams[0];

describe("a split in the news", () => {
	it("tells how the user's club ends its table", () => {
		const [end, ...others] = told(
			...["regular", "regularAll", "regularThrough", "regularOut"].map(
				(one) => one as NewsTemplate,
			),
		);
		expect(others).toEqual([]);
		const table = yearAt().facts.find(
			({ type, stage }) =>
				type === "competition.stageFinished" && stage === "regular",
		) as unknown as { standings: { team: string; rank: number }[] };
		const place = table.standings.find(({ team }) => team === "forge")?.rank;
		const first = table.standings.find(({ rank }) => rank === 1)?.team;
		expect(end).toMatchObject({
			closeness: "own",
			template:
				place === 1
					? "regular"
					: Number(place) <= 6
						? "regularThrough"
						: "regularOut",
			values:
				place === 1
					? { club: "forge" }
					: { club: "forge", rival: first, place },
			figure: { kind: "table", unit: "wins" },
		});
	});

	it("names everyone who falls in its playoffs once, and only them", () => {
		const all = played().filter(({ stage }) => stage === "playoffs");
		const items = told("playoffsOut", "playoffsFinal");
		expect(items.length).toBeGreaterThan(1);
		const out = items.flatMap(({ values }) => values.clubs ?? []);
		const final = all.at(-1) as Series;
		// Four of the six fall before the final.
		expect(out).toHaveLength(4);
		expect(new Set([...out, ...final.teams]).size).toBe(6);
		for (const item of items)
			for (const club of item.values.clubs ?? [])
				expect(
					all.filter(
						({ teams, position }) =>
							teams.includes(club) && position > positionOf(item),
					),
				).toEqual([]);
	});

	it("does not count as still in who plays for no place (#2234)", () => {
		const seeding = played().filter(({ stage }) => stage === "seeding");
		const spare = seeding.flatMap(({ teams }) => teams);
		expect(spare).toHaveLength(2);
		const drawn = told("playoffsOut", "playoffsFinal").flatMap(({ figure }) =>
			figure?.kind === "clubs" ? figure.clubs.map(({ club }) => club) : [],
		);
		expect(drawn.length).toBeGreaterThan(0);
		for (const club of spare) expect(drawn).not.toContain(club);
	});

	it("tells the final once its two clubs are known", () => {
		const [final, ...others] = told("playoffsFinal");
		expect(others).toEqual([]);
		const last = played()
			.filter(({ stage }) => stage === "playoffs")
			.at(-1);
		expect([final?.values.club, final?.values.rival].sort()).toEqual(
			[...(last?.teams ?? [])].sort(),
		);
		expect(final?.figure).toMatchObject({ kind: "clubs" });
	});

	it("tells its title instead of its playoffs the week it ends", () => {
		const last = weeksOf(yearAt()).find(({ items }) =>
			items.some(
				({ class: kind, values }) =>
					kind === "title" && values.competition !== "worlds",
			),
		);
		expect(last?.items.map((item) => item.class)).not.toContain("playoffs");
	});

	it("tells once who goes to an international", () => {
		const items = told("qualified");
		expect(items.map(({ values }) => values.clubs?.length)).toEqual([8]);
		expect(items[0]).toMatchObject({
			values: { competition: "worlds", leagues: ["rift-league"] },
			figure: { kind: "places" },
		});
		expect(items[0]?.values.clubs?.[0]).toBe("forge");
	});
});

describe("an international in the news", () => {
	it.each([
		[
			[
				["sunspoke", "breakwater"],
				["shoal", "forge"],
			],
			["forge", "shoal"],
		],
		[[["sunspoke", "breakwater"]], ["sunspoke", "breakwater"]],
	])(
		"tells of the draw %j the tie of %j, the user's before any",
		(pairs, [club, rival]) => {
			const draw = {
				...{ type: "competition.drawn", competition: "worlds", stage: "cup" },
				...{ tiers: [], pairs, relaxed: [] },
			};
			// A draw has no day: it is of the day played before it.
			const { items } = week([series(["shoal", "sunspoke"], [1, 0]), draw]);
			const draws = items.filter((item) => item.class === "event");
			expect(draws).toMatchObject([
				{
					template: "eventDraw",
					closeness: club === "forge" ? "own" : "league",
					values: { club, rival, competition: "worlds" },
				},
			]);
		},
	);

	it("tells who has not lost while its Swiss stage lasts", () => {
		const items = told("eventUnbeaten");
		expect(items.length).toBeGreaterThan(0);
		for (const item of items) {
			const losers = played()
				.filter(
					({ stage, position }) =>
						stage === "swiss" && position <= positionOf(item),
				)
				.map(loserOf);
			for (const club of item.values.clubs ?? [])
				expect(losers).not.toContain(club);
		}
	});

	it("tells who goes on from a stage, with everyone's names", () => {
		const [item, ...others] = told("eventThrough");
		expect(others).toEqual([]);
		const field = played()
			.filter(({ stage }) => stage === "knockout")
			.flatMap(({ teams }) => teams);
		expect([...(item?.values.clubs ?? [])].sort()).toEqual(
			[...new Set(field)].sort(),
		);
	});

	it("tells each club that reaches the final, by the series that took it", () => {
		const knockout = played().filter(({ stage }) => stage === "knockout");
		const final = knockout.at(-1) as Series;
		const items = told("eventFinalist");
		expect(items.map(({ values }) => values.club).sort()).toEqual(
			[...final.teams].sort(),
		);
		for (const item of items) {
			expect(item).toMatchObject({ importance: 2, figure: { kind: "series" } });
			const semi = knockout.find(
				({ position }) => position === positionOf(item),
			);
			expect(semi?.winner).toBe(item.values.club);
			expect(semi).not.toBe(final);
		}
	});

	it("tells one thing of how it goes each week, and none with its title", () => {
		for (const { items } of weeksOf(yearAt())) {
			const state = items.filter(
				(item) => item.class === "event" && item.template !== "eventFinalist",
			);
			expect(state.length).toBeLessThanOrEqual(1);
			if (
				items.some(
					(item) =>
						item.class === "title" && item.values.competition === "worlds",
				)
			)
				expect(state).toEqual([]);
		}
	});
});

describe("a week that is over", () => {
	it("has no two items with the same id", () => {
		for (const { items } of weeksOf(yearAt()))
			expect(new Set(items.map(({ id }) => id)).size).toBe(items.length);
	});

	it("tells the same however far the year goes on (C1)", () => {
		const last = weeksOf(yearAt());
		const same = (week: (typeof last)[number]) => ({
			...{ week: week.week, items: week.items },
		});
		for (let days = 2; days < smallYear().length; days++) {
			const then = weeksOf(yearAt(days));
			expect(then.map(same)).toEqual(last.slice(0, then.length).map(same));
		}
	});
});
