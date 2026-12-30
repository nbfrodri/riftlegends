import { idiv } from "../../math/int";
import { seriesEvent } from "./competitions";
import { runFigure } from "./fives";
import { recorded } from "./games";
import type { NewsWeek } from "./read";
import { type NewsSource, type Story, toCompetition } from "./story";

// The runs of wins and losses (plan 22; #2234), as they are on Sunday.

/** The series in a row that are news in any league, and in the user's. */
const LONG = { world: 7, own: 5 };
/** The series more after which a run is told again. */
const AGAIN = 3;

interface Run {
	readonly won: boolean;
	readonly count: number;
	/** The last series of the run, and the one it began the week with. */
	readonly position: number;
	readonly before: number;
}

/** The run each club is in when the week ends, within its season. */
function runsAt(week: NewsWeek) {
	const runs = new Map<string, Run>();
	const end = week.end ?? Number.MAX_SAFE_INTEGER;
	const add = (club: string, won: boolean, position: number) => {
		const run = runs.get(club);
		const goesOn = run?.won === won;
		const count = goesOn ? run.count + 1 : 1;
		const isNew = position >= week.position;
		const before = isNew ? (goesOn ? run.before : 0) : count;
		runs.set(club, { won, count, position, before });
	};
	for (const { position, team, opponent } of week.yearSeries()) {
		if (position >= end) break;
		add(team, true, position);
		add(opponent, false, position);
	}
	return runs;
}

/** How many times a run of `count` has been told. */
const timesTold = (count: number, least: number) =>
	count < least ? 0 : 1 + idiv(count - least, AGAIN);

const leagueOf = ({ graph }: NewsWeek, club: string) =>
	graph.teams.get(club)?.competition;

/** Whether `run` got long enough this week; far from the user, only of wins. */
function isNews(week: NewsWeek, club: string, run: Run) {
	const own = week.clubAt(run.position);
	const isNear = own !== null && leagueOf(week, own) === leagueOf(week, club);
	const least = isNear ? LONG.own : LONG.world;
	return (
		(isNear || run.won) &&
		timesTold(run.count, least) > timesTold(run.before, least)
	);
}

/** Whether a title already tells the last series of `run`, for either club. */
const isTold = (week: NewsWeek, { position }: Run) =>
	seriesEvent(week, position) !== `series:${position}`;

export const streaks: NewsSource = {
	facts: ["competition.seriesRecorded", "competition.stageFinished"],
	tell: (week) => {
		const series = new Map(recorded(week).map((one) => [one.position, one]));
		if (!series.size) return [];
		return [...runsAt(week)].flatMap(([club, run]): Story[] => {
			const last = series.get(run.position);
			if (!last || !isNews(week, club, run) || isTold(week, run)) return [];
			const { competition, teams, score, position, day } = last;
			const [a, b] = teams;
			const isFirst = a === club;
			return [
				{
					class: "streak",
					template: run.won ? "streakWins" : "streakLosses",
					...{ position, subject: club, day },
					event: `streak:${club}`,
					values: {
						...{ club, rival: isFirst ? b : a, competition },
						...{ count: run.count },
						score: isFirst ? [...score] : [score[1], score[0]],
					},
					importance: 1,
					link: toCompetition(competition),
					figure: runFigure(week, { club, count: run.count, last: position }),
				},
			];
		});
	},
};
