import type { NewsItem } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { stageKey } from "../../competition/stage-model";
import { lazy } from "../../test/lazy";
import { groupBy } from "../awards";
import {
	careerSeason,
	fileAt,
	managing,
	realYear,
	weeksTold,
} from "./real-year.fixtures";

// Plan 22 (#2234): who is out and who goes on, in every format of the real
// calendar and whoever the user's club is.

interface Series {
	readonly position: number;
	readonly competition: string;
	readonly stage: string;
	readonly teams: readonly [string, string];
	readonly winner: string;
}
/** Played for no place in the playoffs of its split. */
const DEAD = "split-3-seed-low";
/** What each split or event ends with: this many clubs do not fall in it. */
const LEFT: Record<string, number> = { "road-to-msi": 2 };

const year = lazy(() => {
	const { facts, end } = realYear();
	const { graph } = careerSeason(end.career);
	const splitOf = ({ competition, stage }: Series) => {
		const split = graph.nodes.get(stageKey({ competition, stage }))?.stage.name
			?.split;
		return `${competition} ${split ?? ""}`;
	};
	const played = facts.filter(
		({ type }) => type === "competition.seriesRecorded",
	) as unknown as Series[];
	const splits = groupBy(
		played.filter(({ stage }) => stage !== DEAD),
		splitOf,
	);
	const factAt = (item: NewsItem) =>
		facts[Number(item.id.split(":")[1])] as unknown as Series;
	const file = fileAt(facts.length);
	const known = new Map<string, ReturnType<typeof weeksTold>>();
	const told = (club: string) => {
		const weeks =
			known.get(club) ?? weeksTold(end.career, managing(file, club));
		known.set(club, weeks);
		return weeks;
	};
	return { graph, facts, file, splitOf, splits, factAt, told };
});

const itemsOf = (club: string) =>
	year()
		.told(club)
		.flatMap(({ items }) => items);
const EXITS = ["regularOut", "regularMissed", "playoffsOut", "playoffsFinal"];
const tellsExit = (club: string) => (item: NewsItem) => {
	const { template, values } = item;
	return ["regularOut", "regularMissed"].includes(template)
		? values.club === club
		: ["eventOut", "playoffsEnd", ...EXITS].includes(template) &&
				values.clubs?.[0] === club;
};

describe("a season of the real calendar", { timeout: 240_000 }, () => {
	it("tells every exit of the user's club once, whichever it is", () => {
		const { splits, splitOf, factAt, graph } = year();
		const wrong: string[] = [];
		for (const club of graph.teams.keys()) {
			const exits = itemsOf(club).filter(tellsExit(club));
			for (const [split, series] of splits) {
				if (!series.some(({ teams }) => teams.includes(club))) continue;
				const last = series.at(-1) as Series;
				const closing = series.filter(({ stage }) => stage === last.stage);
				// Neither who wins it or its place, nor who loses its final.
				const left = LEFT[last.stage]
					? closing
							.slice()
							.reverse()
							.map(({ winner }) => winner)
							.filter((id, index, all) => all.indexOf(id) === index)
							.filter((id) => {
								const own = closing.filter(({ teams }) => teams.includes(id));
								return own.at(-1)?.winner === id;
							})
					: last.teams;
				expect(left, split).toHaveLength(2);
				const wanted = left.includes(club) ? 0 : 1;
				const told = exits.filter((item) => splitOf(factAt(item)) === split);
				if (told.length !== wanted)
					wrong.push(`${club}, ${split}: ${told.length}`);
				if (told.some(({ closeness }) => closeness !== "own"))
					wrong.push(`${club}, ${split}: not own`);
			}
		}
		expect(wrong).toEqual([]);
	});

	it("names the user's club in every item of an event that is its own", () => {
		for (const club of ["Team WE", "T1", "Gen.G", "G2 Esports"])
			for (const { class: kind, closeness, clubs, id } of itemsOf(club))
				if (kind === "event" && closeness === "own")
					expect(clubs, id).toContain(club);
	});

	it("draws as still in only those who can still win something", () => {
		const { splits, splitOf, factAt } = year();
		let drawn = 0;
		for (const club of ["Team Vitality", "T1", "DetonatioN FocusMe"])
			for (const item of itemsOf(club)) {
				if (item.figure?.kind !== "clubs" || item.template === "eventDraw")
					continue;
				const { position, competition, stage } = factAt(item);
				const all = splits.get(splitOf({ competition, stage } as Series)) ?? [];
				const later = all.filter((one) => one.position > position);
				const closing = all.at(-1)?.stage;
				for (const { club: id, isOut } of item.figure.clubs) {
					const last = all.filter(({ teams }) => teams.includes(id)).at(-1);
					const plays = later.some(({ teams }) => teams.includes(id));
					const won = last?.winner === id && last.stage === closing;
					expect([item.id, id, isOut]).toEqual([item.id, id, !plays && !won]);
					drawn++;
				}
			}
		expect(drawn).toBeGreaterThan(100);
	});

	it("draws nobody as still in once an event is over (#2255)", () => {
		const { graph, splits, factAt } = year();
		// Who falls in the last series before a final, maybe in its same week.
		const last = [...splits.values()]
			.filter(([one]) => one && !graph.leagues.has(one.competition))
			.flatMap((all) =>
				all
					.slice(-3, -1)
					.map(({ teams, winner }) => teams.find((id) => id !== winner) ?? "")
					.flatMap(itemsOf)
					.filter(
						(item) =>
							item.template === "eventOut" &&
							factAt(item).position === all.at(-1)?.position,
					),
			);
		expect(last.length).toBeGreaterThan(0);
		for (const { figure, values } of last)
			expect(figure).toEqual({
				kind: "clubs",
				clubs: values.clubs?.map((club) => ({ club, isOut: true })),
			});
	});

	it("tells who misses the playoffs of the LCP when its table ends", () => {
		const { graph, factAt } = year();
		// Of the club that wins it, whose item names who is out.
		const end = [...graph.teams.values()]
			.filter(({ competition }) => competition === "LCP")
			.flatMap(({ id }) => itemsOf(id))
			.find(
				(item) =>
					item.template === "group" && factAt(item).stage === "split-3-swiss",
			);
		expect(end).toMatchObject({
			template: "group",
			values: { stage: "swiss" },
		});
		expect(end?.values.clubs).toHaveLength(4);
	});

	it("says that who misses the Road to MSI goes on in the league", () => {
		const { factAt, graph } = year();
		const clubs = [...graph.teams.values()].filter(
			({ competition }) => competition === "LCK",
		);
		const ends = clubs.map(({ id }) =>
			itemsOf(id).find(
				(item) =>
					item.class === "regular" && factAt(item).stage === "rounds-1-2",
			),
		);
		const count = (template: string) =>
			ends.filter((item) => item?.template === template).length;
		expect(count("regularMissed")).toBe(4);
		expect(count("regularThrough")).toBe(5);
		for (const end of ends)
			expect(end?.values).toMatchObject({
				goal: "roadToMsi",
				stage: "rounds1And2",
			});
	});

	it("names the table that ends, but for a regular season", () => {
		const { graph, factAt } = year();
		const names = new Set<string | undefined>();
		for (const { id, competition } of graph.teams.values()) {
			if (!["LPL", "LCS", "LEC", "LCK"].includes(competition)) continue;
			for (const item of itemsOf(id)) {
				if (item.class !== "regular") continue;
				const { competition, stage } = factAt(item);
				const name = graph.nodes.get(stageKey({ competition, stage }))?.stage
					.name?.stage;
				const isRegular = name === "regularSeason";
				expect(item.values.stage).toBe(isRegular ? undefined : name);
				if (["regular", "regularAll"].includes(item.template))
					expect(isRegular).toBe(true);
				names.add(name);
			}
		}
		expect([...names]).toEqual(
			expect.arrayContaining(["regularSeason", "middleGroup", "lowerGroup"]),
		);
	});

	it("tells no finalist nor streak in the week of that title", () => {
		const { splits, splitOf, factAt } = year();
		for (const { items } of year().told("T1")) {
			const titles = items.filter((item) => item.class === "title");
			for (const { values, id } of titles) {
				const same = items.filter(
					(item) => item.values.competition === values.competition,
				);
				expect(same.map(({ template }) => template)).not.toContain(
					"eventFinalist",
				);
				const { position } = factAt({ id } as NewsItem);
				const final = [...splits.values()]
					.flat()
					.filter(
						(one) =>
							one.position < position && one.competition === values.competition,
					)
					.reduce((a, b) => (a.position > b.position ? a : b));
				expect(splitOf(final)).toContain(String(values.competition));
				const streaks = items.filter(
					(item) =>
						item.class === "streak" && factAt(item).position === final.position,
				);
				expect(streaks).toEqual([]);
			}
		}
	});

	it("tells of each week the same as it ends and once the year is over", () => {
		const { steps } = realYear();
		// The ranking is of the Monday, still to come in these steps.
		const kinds = ["title", "event", "qualified", "regular", "playoffs"];
		const same = (items: readonly NewsItem[] = []) =>
			items.filter((item) => kinds.includes(item.class));
		const last = new Map(
			year()
				.told("Team Vitality")
				.map((news) => [news.week, news.items]),
		);
		expect(steps.length).toBeGreaterThan(30);
		for (const { career, facts } of steps) {
			const then = weeksTold(career, fileAt(facts)).at(-1);
			expect(same(then?.items)).toEqual(same(last.get(then?.week ?? -1)));
		}
	});
});
