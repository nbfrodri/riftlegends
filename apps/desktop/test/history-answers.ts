import type {
	CareerHistory,
	CareerTeamHistory,
	CareerTitles,
	HistoryPlayer,
	HistorySplit,
	HistoryTitle,
	QueryKind,
} from "@rift-legends/contracts";
import type { careersCore } from "./careers-core";

// What the core answers of a career in its second season, with a real year
// before it, in the league of the fictional clubs (#1722).

const club = (team: string) => ({ team, club: team });
const title = (more: Partial<HistoryTitle>): HistoryTitle => ({
	year: 2026,
	event: "league",
	tournament: "rift-league",
	competition: "rift-league",
	split: "summer",
	champion: club("forge"),
	runnerUp: club("shoal"),
	score: [3, 1],
	...more,
});
const real = title({
	year: 2025,
	event: "worlds",
	tournament: "worlds",
	competition: "Worlds 2025",
	split: null,
	champion: { team: "SK Telecom T1", club: "T1" },
	runnerUp: club("KT Rolster"),
	score: null,
});
const winter = title({
	split: "winter",
	champion: club("shoal"),
	runnerUp: club("forge"),
});
const summer = title({});

const titles: CareerTitles = {
	firstSeason: 2026,
	season: 2027,
	titles: [real, winter, summer],
	inPlay: [
		{
			event: "league",
			tournament: "rift-league",
			startDay: 30,
			splits: ["winter", "summer"],
		},
		{ event: "worlds", tournament: "worlds", startDay: 280, splits: [] },
	],
};

const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
const five: HistoryPlayer[] = ROLES.map((role, at) => ({
	id: `best-${role}`,
	handle: `Best ${role}`,
	role,
	games: 30,
	best: at,
}));

const split = (
	of: HistoryTitle,
	more: Partial<HistorySplit>,
): HistorySplit => ({
	...of,
	final: null,
	lineup: five,
	others: [],
	substitutes: [],
	coach: null,
	mvp: null,
	finalMvp: null,
	places: [],
	...more,
});

const year = (more: Partial<CareerHistory>): CareerHistory => ({
	year: 2026,
	real: false,
	splits: [],
	allPro: [],
	inPlay: [],
	...more,
});
const YEARS: Record<number, CareerHistory> = {
	2025: year({
		year: 2025,
		real: true,
		splits: [split(real, { lineup: five.slice(0, 2) })],
	}),
	2026: year({
		splits: [
			split(winter, {}),
			split(summer, {
				final: { series: "rift-league/final", stage: "playoffs", day: 200 },
				finalMvp: { id: "best-mid", handle: "Best mid", line: null },
				places: [
					{ team: "forge", from: 1, to: 1 },
					{ team: "shoal", from: 2, to: 2 },
				],
			}),
		],
		allPro: [
			{
				league: "rift-league",
				teams: [
					five.map(({ id, handle }, at) => ({
						id,
						handle,
						role: ROLES[at] ?? "top",
						team: "forge",
						games: 30,
						best: at,
						rating: 840,
						bonus: 20,
						score: 860,
					})),
				],
			},
		],
	}),
	2027: year({ year: 2027, inPlay: titles.inPlay }),
};

const result = (of: HistoryTitle, rival: string) => ({
	year: of.year,
	event: of.event,
	tournament: of.tournament,
	competition: of.competition,
	split: of.split,
	...club("forge"),
	rival: club(rival),
});
const teamHistory: CareerTeamHistory = {
	team: "forge",
	coaches: [],
	best: [2026],
	years: [
		{
			year: 2026,
			real: false,
			place: { from: 1, to: 1 },
			titles: [result(summer, "shoal")],
			lostFinals: [result(winter, "shoal")],
			coach: { id: "coach", handle: "The Coach" },
			five,
		},
		{
			year: 2027,
			real: false,
			place: null,
			titles: [],
			lostFinals: [],
			coach: null,
			five: [],
		},
	],
};

type Career = Pick<ReturnType<ReturnType<typeof careersCore>["apis"]>, "core">;

const ANSWERS: Partial<Record<QueryKind, (params: never) => unknown>> = {
	"career.titles": () => titles,
	"career.history": ({ year }: { year: number }) => YEARS[year] ?? null,
	"career.teamHistory": () => teamHistory,
};

/** The core of `career` answers the history above, whatever it has played. */
export function withHistory({ core }: Career) {
	const query = core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	core.query.mockImplementation(async (request) => {
		const kind: QueryKind = request.kind;
		const answer = ANSWERS[kind];
		if (!answer) return query(request);
		return { ok: true, view: answer(request.params as never) } as never;
	});
}

/** The parameters of every question of `kind` so far. */
export const asked = ({ core }: Career, kind: QueryKind) =>
	core.query.mock.calls.flatMap(([query]) =>
		query.kind === kind ? [query.params] : [],
	);
