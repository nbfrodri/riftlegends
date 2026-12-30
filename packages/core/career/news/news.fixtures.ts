import {
	type CareerNews,
	type NewsItem,
	type NewsWeekRef,
	newsView,
	ROLES,
} from "@rift-legends/contracts";
import type { Fact } from "../../server/dispatcher";
import type { Career } from "../career";
import { careerCore, forgeAt } from "../career.fixtures";
import { dayReached } from "../day-reached";
import { projectFacts } from "../projections";
import { careerNews } from "./index";
import type { NewsFile } from "./read";

// The news of facts written by hand, over a career that has just started.

/** A new fictional career of Forge's and the facts that made it. */
function openCareer() {
	const game = careerCore({ fictional: forgeAt() });
	const facts = game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 7,
	});
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return { career, facts };
}

/** `facts` with the positions a career would give them. */
export const inPositions = (
	facts: readonly { readonly type: string }[],
): Fact[] => facts.map((fact, position) => ({ ...fact, position }));

/** What the store reads of a career with `facts`. */
export function fileOf(facts: readonly Fact[]): NewsFile {
	const { rows } = projectFacts(null, facts);
	const { weeks, rankingSeries, rankingWeeks } = rows;
	const until = (end = Infinity) => end;
	return {
		newsWeeks: () => weeks,
		newsRows: ({ year, week, position: from }, end, types) => {
			const inWeek = ({ position }: { position: number }) =>
				position >= from && position < until(end);
			const isWeek = (row: { year: number; week: number }) =>
				row.year === year && row.week === week;
			const start = rankingWeeks.findIndex(isWeek);
			return {
				facts: facts.filter((f) => inWeek(f) && types.includes(f.type)),
				series: rankingSeries.filter(
					(row) => inWeek(row) && row.score[0] > row.score[1],
				),
				ranking: rankingWeeks.filter(isWeek).sort((a, b) => a.place - b.place),
				leaderBefore:
					rankingWeeks
						.slice(0, start < 0 ? 0 : start)
						.filter(({ place }) => place === 1)
						.at(-1)?.team ?? null,
			};
		},
		newsTransfers: (year, week, before) => {
			const first = weeks.find((row) => row.year === year && row.week >= week);
			return facts.filter(
				({ type, position }) =>
					type === "market.transferred" &&
					position >= (first?.position ?? before) &&
					position < before,
			);
		},
		newsLastSeries: (team, before, rival) => {
			const last = rankingSeries
				.filter(
					(row) =>
						row.team === team &&
						row.position < before &&
						(rival === undefined || row.opponent === rival),
				)
				.at(-1);
			const fact = facts.find(({ position }) => position === last?.position);
			return last && fact && { year: last.year, day: Number(fact.day), fact };
		},
		newsGames: (before, count) =>
			facts
				.filter(
					({ type, position }) => type === "match.ended" && position < before,
				)
				.slice(-count),
		newsSeries: (year) =>
			rankingSeries.filter(
				(row) => row.year === year && row.score[0] > row.score[1],
			),
		titles: () => rows.titles,
		trajectoryRows: () => rows,
		awardRows: (wanted) => {
			const of = <T extends { year: number }>(all: readonly T[]) =>
				all.filter(({ year }) => year === wanted);
			return {
				honours: of(rows.honours),
				placings: of(rows.placings),
				rosters: of(rows.rosters),
				players: of(rows.players),
				teams: of(rows.teams),
			};
		},
	};
}

/** The news of the week `at`, as the contract admits them. */
export function newsOf(
	career: Career,
	file: NewsFile,
	at?: NewsWeekRef,
): CareerNews | null {
	const news = careerNews(career, file, at);
	return news && newsView.parse(news);
}

export const { career: opened, facts: opening } = openCareer();
export const YEAR = 2026;
export const LEAGUE = "rift-league";
/** The career once its season is over, so that every week is. */
export const over = (() => {
	const { season } = opened.season;
	if (!season) throw new Error("no season");
	const stages = new Map();
	const done = { ...season, stages, calendar: [] };
	return { ...opened, season: { ...opened.season, season: done } };
})();
export const closing = {
	type: "season.created",
	year: YEAR + 1,
	competitions: [],
	teams: [],
};

/** The news of the week of day 11 with `told` in it, and the next one empty. */
export function week(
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
export const itemsOf = (...args: Parameters<typeof week>) =>
	week(...args).items.map(brief);

export const moved = (player: string, change: object) => ({
	type: "market.transferred",
	day: 11,
	player,
	from: "shoal",
	to: "breakwater",
	fee: 0,
	...change,
});
export const series = (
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
/**
 * A game of `teams`, each player with 60 but for those of `ratings`; `five`
 * says who plays instead of someone.
 */
export const game = (
	teams: readonly [string, string],
	ratings: Readonly<Record<string, number>> = {},
	five: Readonly<Record<string, string>> = {},
) => ({
	...{ type: "match.ended", winner: teams[0], duration: 1800 },
	players: teams.flatMap((team) =>
		ROLES.map((role) => {
			const starter = `${team}-${role}`;
			const player = five[starter] ?? starter;
			return {
				...{ team, player, rating: ratings[player] ?? 60, champion: "x" },
				...{ kills: 1, deaths: 0, assists: 2, participation: 5000 },
				...{ gold: 8000, damage: 5000, vision: 10 },
			};
		}),
	),
});

export const managerOf = (club: string) => {
	const manager = opened.managers.find(({ team }) => team === club);
	if (!manager) throw new Error(`${club} has no manager`);
	return { id: manager.id, nick: manager.nick };
};

/** The career resting on the season day `day`, with no series played. */
export function careerAt(day: number): Career {
	const { season } = opened.season;
	if (!season) throw new Error("no season");
	const career = {
		...opened,
		season: { ...opened.season, season: { ...season, reached: day } },
	};
	if (dayReached({ career }) !== day) throw new Error(`not on day ${day}`);
	return career;
}

type Won = readonly [
	position: number,
	team: string,
	split?: string | undefined,
];
const wonBy = ([position, team]: Won) => ({
	...{ year: YEAR, competition: LEAGUE, position, team },
	mvp: { player: `${team}-mid`, team } as never,
});

/**
 * The file whose career won `titles`, by the position of their last fact; that
 * of a split that is not the last one says which.
 */
export const withTitles =
	(titles: readonly Won[]) =>
	(file: NewsFile): NewsFile => ({
		...file,
		titles: () =>
			titles.map((won) => ({
				...wonBy(won),
				...{ split: won[2] ?? "", stage: "final", day: 11 },
				...{ runnerUp: null, score: null },
			})),
		trajectoryRows: () => ({
			...file.trajectoryRows(),
			honours: titles.filter(([, , split]) => !split).map(wonBy),
		}),
	});

/** The end of the league, after which it has its title. */
export const ended = {
	...{ type: "competition.stageFinished", competition: LEAGUE },
	...{ stage: "final", standings: [] },
};
