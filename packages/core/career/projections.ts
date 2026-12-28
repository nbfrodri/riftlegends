import { mvpOf } from "../draft/summary";
import type { Fact } from "../server/dispatcher";
import type { EndedGame } from "../stats/sums";
import {
	assignedCoach,
	type Honour,
	MOVE_FACTS,
	type Move,
	movements,
	type Placing,
	remainingCoach,
	returnedCoach,
	type SplitRoster,
	type Title,
} from "./history";
import { foldMail, MAIL_FACTS } from "./mail/fold";
import type { MailRow } from "./mail/threads";
import { type ManagerRow, managerRow } from "./manager-history";
import {
	type Candidate,
	type ProjectionContext,
	type SeasonCreated,
	splitOf,
	startSeason,
	titleOf,
} from "./projection-season";
import {
	RankingProjection,
	type RankingSeason,
	type RankingTeam,
} from "./ranking-projection";
import {
	type HeadToHead,
	type PlayerStats,
	type SeriesRecorded,
	SeriesTotals,
	type TeamStats,
	WaitingGames,
} from "./stat-rows";
import type { TrajectoryRow } from "./trajectory";
import { type CareerWeek, foldWeeks } from "./weeks";

export { championRoster } from "./history";
export { finalPlacings } from "./placings";
export type { ProjectionContext } from "./projection-season";

// Projections of a career (plan 13, R1 and R2, #731): honours, player and
// team stat sums per season and competition (plan 42, E5), head-to-head and
// the manager's trajectory and world ranking, as a fold of its facts. The
// store adds the rows of each command to its `projections_*` tables, and can
// drop them and fold every fact again.

/** The only facts that change a projection; the store reads just these. */
export const PROJECTED_FACTS = [
	...new Set([
		...MOVE_FACTS,
		...MAIL_FACTS,
		"career.created",
		"career.dayReached",
		"career.managerHired",
		"career.managerLeft",
		"match.ended",
		"competition.seriesPending",
		"competition.stageFinished",
	] as const),
];

export interface Projections {
	readonly rankingSeries: Readonly<RankingProjection["series"]>;
	readonly rankingWeeks: Readonly<RankingProjection["weeks"]>;
	readonly honours: readonly Honour[];
	readonly titles: readonly Title[];
	readonly placings: readonly Placing[];
	readonly moves: readonly Move[];
	readonly rosters: readonly SplitRoster[];
	readonly players: readonly PlayerStats[];
	readonly teams: readonly TeamStats[];
	readonly headToHead: readonly HeadToHead[];
	readonly trajectory: readonly TrajectoryRow[];
	readonly managers: readonly ManagerRow[];
	readonly weeks: readonly CareerWeek[];
	/** The manager's messages that are over (plan 56). */
	readonly mail: readonly MailRow[];
}

interface StageFinished {
	competition: string;
	stage: string;
	standings: {
		team: string;
		rank: number;
		seriesWins: number;
		seriesLosses: number;
	}[];
}
/**
 * Folds `facts` on from `context` (`null` before the first season). Returns
 * the context after them and the rows they add, one per key: the store adds
 * them to its tables. `reached` is the season day the career is at after
 * them, which closes a ranking week before the next series (P2). `mailGone`
 * are the messages saved before that are open again: their rows go.
 */
export function projectFacts(
	context: ProjectionContext | null,
	facts: readonly Fact[],
	ratings: readonly RankingTeam[] = [],
	reached?: number,
): {
	context: ProjectionContext | null;
	rows: Projections;
	mailGone: readonly string[];
} {
	// The games waiting for their series live apart, summed in place, and go
	// back into the context at the end.
	const waiting = new WaitingGames(context?.pending);
	const ranking = new RankingProjection(context?.ranking);
	let current = context;
	const moves: Move[] = [];
	const placings: Placing[] = [];

	const trajectory: TrajectoryRow[] = [];
	const managers: ManagerRow[] = [];
	const honours: Honour[] = [];
	const titles: Title[] = [];
	const totals = new SeriesTotals();
	function record(
		state: ProjectionContext,
		year: number,
		recorded: SeriesRecorded,
	) {
		const { competition, stage, day, winner, teams, score } = recorded;
		const series = waiting.take();
		const split = splitOf(state, competition, stage);
		totals.add(year, recorded, series, split?.split ?? "");
		if (!split?.final || split.title !== stage) return { ...state, day };
		const first = teams[0] === winner;
		const candidate: Candidate = {
			winner,
			loser: teams[first ? 1 : 0],
			score: first ? score : [score[1], score[0]],
			mvp: mvpOf(
				series.games.map((g) => g.lines),
				winner,
			),
		};
		return {
			...state,
			day,
			candidates: { ...state.candidates, [competition]: candidate },
		};
	}

	function finish(state: ProjectionContext, year: number, fact: Fact) {
		const { competition, stage, standings } = fact as unknown as StageFinished;
		for (const { team, rank, seriesWins, seriesLosses } of standings) {
			if (seriesWins !== 0 || seriesLosses !== 0)
				placings.push({
					position: fact.position,
					year,
					competition,
					stage,
					team,
					rank,
				});
			if (team === state.team)
				trajectory.push({
					kind: "result",
					year,
					team,
					competition,
					stage,
					rank,
				});
		}
		const first = standings.find((row) => row.rank === 1);
		if (!first) return state;
		const { position } = fact;
		const won = { year, competition, team: first.team, position };
		const title = titleOf(state, stage, won);
		if (!title) return state;
		titles.push(title);
		if (state.finals[competition] === stage)
			honours.push({ ...won, mvp: title.mvp });
		const { [competition]: _done, ...candidates } = state.candidates;
		return { ...state, candidates };
	}

	function step(state: ProjectionContext, fact: Fact): ProjectionContext {
		const { team, year, day } = state;
		const { position } = fact;
		if (fact.type === "season.created") {
			const next = startSeason(team, fact as unknown as SeasonCreated);
			waiting.clear();
			ranking.start(fact as unknown as RankingSeason, ratings);
			const opening = { position, year: Number(fact.year), team, day: 0 };
			managers.push({ kind: "season", position, year: opening.year });
			// Without a club, the user arrives nowhere until an offer (W4).
			if (fact.humanTeam !== undefined)
				trajectory.push({ kind: "arrived", ...opening });
			return { ...next, coach: state.coach };
		}
		if (year === null) return state;
		ranking.apply(fact);
		switch (fact.type) {
			case "career.offerAccepted": {
				const to = String(fact.to);
				trajectory.push({ kind: "arrived", position, year, team: to, day });
				moves.push(
					...returnedCoach(state.coach, team, { position, year, day }),
				);
				return { ...state, team: to, coach: undefined };
			}
			case "career.managerHired":
			case "career.managerLeft":
				managers.push(...managerRow(fact, year, day));
				break;
			case "career.sacked":
				trajectory.push({
					kind: "sacked",
					position,
					year,
					team,
					day,
					reason: String(fact.reason),
				});
				moves.push(
					...returnedCoach(state.coach, team, { position, year, day }),
				);
				return { ...state, coach: null };
			case "career.objectiveResolved":
				trajectory.push({
					kind: "objective",
					year,
					team,
					met: Boolean(fact.met),
				});
				break;
			case "competition.stageFinished":
				return finish(state, year, fact);
			case "match.ended":
				// Each game waits for its official series. Filter scrims here when added (#1489).
				waiting.add(fact as unknown as EndedGame);
				break;
			case "competition.seriesPending":
			case "career.dayReached":
				return { ...state, day: Number(fact.day) };
			case "competition.seriesRecorded":
				return record(state, year, fact as unknown as SeriesRecorded);
			case "staff.assigned":
				moves.push(...movements(fact, year, day));
				return { ...state, coach: assignedCoach(state.coach, fact, team) };
			default: {
				const added = movements(fact, year, day);
				moves.push(...added);
				return { ...state, coach: remainingCoach(state.coach, team, added) };
			}
		}
		return state;
	}
	for (const fact of facts) {
		// Tournament and exhibition emit season.created too, but never career.created.
		if (fact.type === "career.created")
			current = {
				team: String(fact.team),
				day: 0,
				year: null,
				finals: {},
				splits: {},
				candidates: {},
			};
		else if (current) current = step(current, fact);
	}
	if (reached !== undefined) ranking.reach(reached);
	const { weeks, week } = foldWeeks(facts, context);
	const mail = foldMail(facts, context?.mail);
	return {
		context: current && {
			...current,
			week,
			pending: waiting.toPending(),
			ranking: ranking.context(),
			mail: mail.context,
		},
		rows: {
			rankingSeries: ranking.series,
			rankingWeeks: ranking.weeks,
			honours,
			titles,
			moves,
			placings,
			...totals.rows(),
			trajectory,
			managers,
			weeks,
			mail: mail.rows,
		},
		mailGone: mail.gone,
	};
}
