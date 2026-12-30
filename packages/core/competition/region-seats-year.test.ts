import { competitionViews } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { internationalsOf } from "../career/market-internationals";
import { resolveObjectives } from "../career/objectives";
import { readSeason, saveSeason } from "../career/saved-season";
import { lazy } from "../test/lazy";
import type { RunningSeason } from "./handlers";
import { quickDay, quickYear } from "./quick-season.fixtures";
import {
	earlierFormats,
	fixedByeFormats,
	MSI_FINAL,
} from "./region-seats.fixtures";
import { seasonOverview } from "./season-overview";
import { bracketView, destinationsView, standingsView } from "./season-views";
import { stageKey } from "./stage-model";

// Plan 12, extra Worlds places from the MSI (#2032, #2033), over whole real
// years without their games: the results change from one year to another. The
// winner of First Stand gives the MSI's bye (#2035): the LCK, the CBLOL in the
// fourth year, the LEC in the fifth and the LPL in the sixth.

const SEED = 42;
const years = lazy(() =>
	[0, 1, 2, 3, 4, 5].map((results) => quickYear(SEED, results)),
);

const goingTo = (season: RunningSeason, event: string) =>
	[...season.qualifications.values()].filter(({ to }) => to === event);
const worldsOf = (season: RunningSeason) => goingTo(season, "worlds");
const placesOf = (season: RunningSeason) => {
	const count: Record<string, number> = {};
	for (const { from } of worldsOf(season))
		count[String(from)] = (count[String(from)] ?? 0) + 1;
	return count;
};
const last = (days: readonly RunningSeason[]) => days.at(-1) as RunningSeason;
/** The two leagues with a place from the MSI, by its final table. */
const winnersOf = (season: RunningSeason) => {
	const { rows } = season.stages.get(MSI_FINAL)?.standings ?? { rows: [] };
	return [
		...new Set(
			rows.map(({ team }) => season.graph.teams.get(team)?.competition),
		),
	].slice(0, 2);
};
const afterMsi = (days: readonly RunningSeason[]) =>
	days.find((season) => season.outcomes.has(MSI_FINAL)) as RunningSeason;

const MSI_LEAGUES = ["LCK", "LPL", "LEC", "LCP", "LCS", "CBLOL"];

const lastStageOf = (season: RunningSeason, league: string) => {
	const rule = season.graph.awards.get("worlds")?.get(league)?.at(-1);
	if (!rule) throw new Error(`${league} has no place at Worlds`);
	return rule.stage;
};
/** The MSI champion, its league and the stage where it keeps its place. */
const championOf = (season: RunningSeason) => {
	const { rows } = season.stages.get(MSI_FINAL)?.standings ?? { rows: [] };
	const team = String(rows.find(({ rank }) => rank === 1)?.team);
	const league = String(season.graph.teams.get(team)?.competition);
	return { team, league, key: stageKey(lastStageOf(season, league)) };
};
/** The teams whose row says «Worlds» in the table that gives the places. */
const toWorlds = (season: RunningSeason, league: string) => {
	const { rows, destinations } = competitionViews.standings.parse(
		standingsView({ season } as never, lastStageOf(season, league)),
	);
	return rows
		.filter(({ rank }) =>
			destinations.some(
				({ competition, from, to }) =>
					competition === "worlds" && from <= rank && rank <= to,
			),
		)
		.map(({ team }) => team);
};

describe("a year with the MSI's places", { timeout: 120_000 }, () => {
	it("Q3: real brackets keep places through play-ins, draws and Swiss", () => {
		const seen = new Set<string>();
		for (const days of years()) checkBracketSeeds(last(days), seen);
		expect([...seen].sort()).toEqual([
			"extra",
			"first-stand",
			"msi",
			"tiebreak",
			"worlds",
		]);
	});

	it("W1, W2: sends 19 teams, four of the two leagues that won a place", () => {
		const seen = new Set<string | undefined>();
		for (const days of years()) {
			const season = last(days);
			expect(season.outcomes.size).toBe(season.graph.nodes.size);
			const winners = winnersOf(season);
			for (const league of winners) seen.add(league);
			expect(placesOf(season)).toEqual(
				Object.fromEntries(
					MSI_LEAGUES.map((league) => [
						league,
						(league === "CBLOL" ? 2 : 3) + (winners.includes(league) ? 1 : 0),
					]),
				),
			);
		}
		// Not always the same two, or the years would prove nothing.
		expect(seen.size).toBeGreaterThan(2);
	});

	it("W7: the last stage of each league, not started, tells the place at stake and then who won it", () => {
		const tell = (season: RunningSeason, league: string) =>
			competitionViews.standings.shape.destinations.parse(
				destinationsView({ season } as never, lastStageOf(season, league)),
			);
		for (const days of years()) {
			const [first] = days as [RunningSeason];
			const decided = afterMsi(days);
			const winners = winnersOf(decided);
			const { team: champion } = championOf(decided);
			const { rows } = decided.stages.get(MSI_FINAL)?.standings ?? { rows: [] };
			for (const league of MSI_LEAGUES) {
				const stage = stageKey(lastStageOf(decided, league));
				expect(decided.stages.has(stage)).toBe(false);
				const count = league === "CBLOL" ? 2 : 3;
				const own = { from: 1, to: count, competition: "worlds" };
				const extra = { from: count + 1, to: count + 1, competition: "worlds" };
				expect(tell(first, league)).toEqual([
					own,
					{ ...extra, extra: { by: "msi" } },
				]);
				const best = rows.find(
					({ team }) => decided.graph.teams.get(team)?.competition === league,
				)?.team;
				expect(tell(decided, league)).toEqual(
					winners.includes(league)
						? [
								own,
								{
									...extra,
									extra: {
										by: "msi",
										won: {
											team: best,
											champion: best === champion,
											...(best === champion && { open: true }),
										},
									},
								},
							]
						: [own],
				);
			}
		}
	});

	it("D1: the overview names the leagues that win a place once the MSI ends, and the user's", () => {
		const days = years()[0] as RunningSeason[];
		const decided = afterMsi(days);
		const before = days[days.indexOf(decided) - 1] as RunningSeason;
		const extraOf = (season: RunningSeason, humanTeam?: string) =>
			competitionViews.overview
				.parse(seasonOverview({ ...season, humanTeam }))
				.competitions.flatMap(({ id, extraPlaces }) =>
					extraPlaces ? [{ id, ...extraPlaces }] : [],
				);
		expect(extraOf(before)).toEqual([]);
		const { team, league } = championOf(decided);
		const [found, ...others] = extraOf(decided, team);
		expect(others).toEqual([]);
		// The day of its last series, inside the window of its last stage.
		const played = days.filter(({ playedDays }, at) =>
			[...playedDays.keys()].some(
				(id) => id.includes('"msi"') && !days[at - 1]?.playedDays.has(id),
			),
		);
		expect(played.at(-1)).toBe(decided);
		const [day = Infinity] = [...decided.playedDays].flatMap(([id, on]) =>
			before.playedDays.has(id) ? [] : [on],
		);
		const window = decided.calendar.find(
			({ ref }) => stageKey(ref) === MSI_FINAL,
		);
		expect(window?.endDay).toBeGreaterThan(day);
		expect(found).toMatchObject({ id: "worlds", by: "msi", day });
		expect(found?.leagues.map((entry) => entry.league)).toEqual(
			winnersOf(decided),
		);
		expect(found?.leagues[0]).toEqual({
			league,
			team,
			champion: true,
			mine: true,
			places: league === "CBLOL" ? 3 : 4,
		});
		expect(found?.leagues[1]).toMatchObject({ champion: false, mine: false });
	});

	it.each(["worlds", "msi"])(
		"W8: a club asked for %s is told no only when no place can come, and never wrongly",
		(event) => {
			const objective = [
				{ id: "qualify", kind: "qualify" as const, to: [event] },
			];
			for (const days of years()) {
				const end = last(days);
				const going = new Set(goingTo(end, event).map(({ team }) => team));
				for (const league of MSI_LEAGUES)
					for (const { id, competition } of end.graph.teams.values()) {
						if (competition !== league) continue;
						const told = days
							.map((season) => resolveObjectives(season, id, objective, [])[0])
							.find((verdict) => verdict);
						expect([id, told]).toEqual([
							id,
							{
								objective: "qualify",
								met: going.has(id),
								qualified: going.has(id) ? event : null,
							},
						]);
					}
			}
		},
	);

	it("W8: waits for the MSI when the league ended before it", () => {
		const end = last(years()[0] as RunningSeason[]);
		const league = winnersOf(end)[0] as string;
		const rule = end.graph.awards.get("worlds")?.get(league)?.at(-1);
		const table = end.stages.get(stageKey(rule?.stage as never))?.standings;
		const fifth = table?.rows.find(({ rank }) => rank === 5)?.team as string;
		const objective = [
			{ id: "qualify", kind: "qualify" as const, to: ["worlds"] },
		];
		const stages = new Map(end.stages);
		stages.delete(MSI_FINAL);
		const qualifications = new Map(
			[...end.qualifications].filter(
				([, { team }]) =>
					team !== fifth &&
					// The fourth place is the MSI's.
					table?.rows.find((row) => row.team === team)?.rank !== 4,
			),
		);
		const waiting = { ...end, stages, qualifications };
		expect(resolveObjectives(waiting, fifth, objective, [])).toEqual([]);
	});

	it.each([
		["worlds", 19],
		["msi", 11],
	])(
		"W9: locks the squad of every team that goes to %s, and only of those",
		(event, size) => {
			for (const days of years()) {
				const season = last(days);
				const locked = internationalsOf(season)
					.filter(({ competition }) => competition === event)
					.map(({ team }) => team);
				expect(locked).toHaveLength(size);
				expect([...locked].sort()).toEqual(
					goingTo(season, event)
						.map(({ team }) => team)
						.sort(),
				);
			}
		},
	);

	it("names in the table of each league the teams that go to Worlds", () => {
		let below = 0;
		for (const days of years()) {
			const season = last(days);
			for (const league of MSI_LEAGUES) {
				const going = worldsOf(season).filter(({ from }) => from === league);
				below += going.filter(({ via }) => via === "champion").length;
				expect([league, ...toWorlds(season, league)].sort()).toEqual(
					[league, ...going.map(({ team }) => String(team))].sort(),
				);
			}
		}
		// Without a champion below its league's last place it would prove little.
		expect(below).toBeGreaterThan(0);
	});

	it("names the MSI champion while the last stage of its league is played", () => {
		let seen = 0;
		for (const days of years()) {
			const { team, league, key } = championOf(last(days));
			for (const season of days) {
				const stage = season.stages.get(key);
				if (!stage || stage.done || !season.outcomes.has(MSI_FINAL)) continue;
				if (!stage.standings.rows.some((row) => row.team === team)) continue;
				seen++;
				expect(toWorlds(season, league)).toContain(team);
			}
		}
		expect(seen).toBeGreaterThan(0);
	});

	it("gives the place to the next team when the champion is not in the last stage", () => {
		for (const days of years()) {
			const season = last(days);
			const { team, league, key } = championOf(season);
			const stage = season.stages.get(key);
			if (!stage) throw new Error(`${key} was not played`);
			const rows = stage.standings.rows
				.filter((row) => row.team !== team)
				.map((row, index) => ({ ...row, rank: index + 1 }));
			const without = { ...stage, standings: { ...stage.standings, rows } };
			const table = {
				...season,
				stages: new Map(season.stages).set(key, without),
				outcomes: new Map(season.outcomes).set(key, without),
			};
			expect(toWorlds(table, league)).toEqual(
				rows.slice(0, league === "CBLOL" ? 3 : 4).map((row) => row.team),
			);
		}
	});

	it("W12: gives the same places when saved and reopened after the MSI", () => {
		const days = years()[1] as RunningSeason[];
		const open = afterMsi(days);
		const saved = saveSeason({ season: open });
		let season = readSeason(saved, open.content).season as RunningSeason;
		for (let next = quickDay(season, 1); next; next = quickDay(season, 1))
			season = next.season;
		expect(season.qualifications).toEqual(last(days).qualifications);
	});
});

const FIRST_STAND_FINAL = stageKey({
	competition: "first-stand",
	stage: "knockout",
});
const teamsIn = (season: RunningSeason, stage: string) =>
	(
		season.stages.get(stageKey({ competition: "msi", stage }))?.standings
			.rows ?? []
	).map(({ team }) => team);
/** The league with two teams at the MSI and none of them in the play-in. */
const byeOf = (season: RunningSeason) => {
	const leagueOf = (team: string) => season.graph.teams.get(team)?.competition;
	const playin = teamsIn(season, "playin").map(leagueOf);
	return MSI_LEAGUES.filter(
		(league) => league !== "CBLOL" && !playin.includes(league),
	);
};
/** The best league of First Stand that sends two teams to the MSI. */
const bestOfFirstStand = (season: RunningSeason) =>
	[...(season.stages.get(FIRST_STAND_FINAL)?.standings.rows ?? [])]
		.sort((a, b) => a.rank - b.rank)
		.map(({ team }) => season.graph.teams.get(team)?.competition)
		.find((league) => league !== "CBLOL");

describe("a year with the MSI's bye (#2035)", { timeout: 120_000 }, () => {
	it("gives it to the best region of First Stand, with 11 teams that play once", () => {
		const byes = years().map((days) => {
			const season = last(days);
			const playin = teamsIn(season, "playin");
			const bracket = teamsIn(season, "bracket");
			expect([playin.length, bracket.length]).toEqual([4, 8]);
			// The winner of the play-in is in both.
			const field = new Set([...playin, ...bracket]);
			expect([...field].sort()).toEqual(
				goingTo(season, "msi")
					.map(({ team }) => String(team))
					.sort(),
			);
			expect(field.size).toBe(11);
			expect(byeOf(season)).toEqual([bestOfFirstStand(season)]);
			return byeOf(season)[0];
		});
		expect(byes).toEqual(["LCK", "LCK", "LCK", "LCK", "LEC", "LPL"]);
	});

	it("gives the same when saved and reopened after First Stand", () => {
		const days = years()[4] as RunningSeason[];
		const open = days.find((season) =>
			season.outcomes.has(FIRST_STAND_FINAL),
		) as RunningSeason;
		let season = readSeason(saveSeason({ season: open }), open.content)
			.season as RunningSeason;
		for (let next = quickDay(season, 4); next; next = quickDay(season, 4))
			season = next.season;
		expect(byeOf(season)).toEqual(["LEC"]);
		expect(teamsIn(season, "playin")).toEqual(teamsIn(last(days), "playin"));
	});

	it("stays with the LPL in a career with the earlier format", () => {
		for (const competitions of [fixedByeFormats, earlierFormats]) {
			const season = last(quickYear(SEED, 4, { competitions }));
			expect(bestOfFirstStand(season)).toBe("LEC");
			expect(byeOf(season)).toEqual(["LPL"]);
		}
	});
});

it.each([2027, 2030])(
	"W10: a career with the earlier formats keeps 4, 4, 3, 3, 3 and 2 in %i",
	(year) => {
		for (const results of [0, 1]) {
			const days = quickYear(SEED, results, {
				year,
				competitions: earlierFormats,
			});
			// An earlier save has no seats in its graph.
			expect(last(days).graph.seatings?.size ?? 0).toBe(0);
			expect(placesOf(last(days))).toEqual({
				LCK: 4,
				LPL: 4,
				LEC: 3,
				LCP: 3,
				LCS: 3,
				CBLOL: 2,
			});
		}
	},
	120_000,
);

function checkBracketSeeds(season: RunningSeason, seen: Set<string>) {
	for (const [key, node] of season.graph.nodes) {
		if (!node.bracket) continue;
		const { competition } = node.ref;
		const view = competitionViews.bracket.parse(
			bracketView({ season } as never, node.ref),
		);
		const seeds = view.entrySeeds;
		expect(seeds, key).toBeDefined();
		for (const { team } of season.stages.get(key)?.standings.rows ?? []) {
			const seed = seeds?.[team];
			expect(seed, team).toBeDefined();
			if (season.graph.leagues.has(competition)) {
				const tables = [...season.graph.nodes.values()].filter(
					(other) =>
						other.ref.competition === competition &&
						!other.bracket &&
						other.stage.name?.split === node.stage.name?.split,
				);
				const ranks = tables.flatMap(({ ref }) => {
					const outcome = season.outcomes.get(stageKey(ref));
					const groups = outcome?.groups;
					return (
						groups ? [groups.winner, groups.loser] : [outcome?.standings]
					).flatMap(
						(table) =>
							table?.rows
								.filter((row) => row.team === team)
								.map((row) => {
									if (row.explanation.criterion === "tiebreakerSeries")
										seen.add("tiebreak");
									return row.rank;
								}) ?? [],
					);
				});
				expect(ranks, key).toContain(seed?.place);
				expect(seed?.league).toBeUndefined();
			} else {
				seen.add(competition);
				if (competition === "worlds" && seed?.place === 4) seen.add("extra");
				const seat = JSON.stringify([competition, seed?.league, seed?.place]);
				expect(season.qualifications.get(seat)?.team, key).toBe(team);
				expect(seed?.split).toBe(
					(
						{
							"first-stand": "winter",
							msi: "spring",
							worlds: "summer",
						} as Record<string, string>
					)[competition],
				);
			}
		}
	}
}
