import { mvpOf } from "../draft/summary";
import type { Fact } from "../server/dispatcher";
import type { EndedGame } from "../stats/sums";
import {
	assignedCoach,
	type CoachPost,
	type Honour,
	MOVE_FACTS,
	type Move,
	movements,
	type Placing,
	type Roster,
	remainingCoach,
	returnedCoach,
} from "./history";
import { type ManagerRow, managerRow } from "./manager-history";
import { type SeasonCreated, startSeason } from "./projection-season";
import {
	type RankingContext,
	RankingProjection,
	type RankingSeason,
	type RankingTeam,
} from "./ranking-projection";
import {
	type HeadToHead,
	type PendingGames,
	type PlayerStats,
	type SeriesRecorded,
	SeriesTotals,
	type TeamStats,
	WaitingGames,
} from "./stat-rows";
import type { TrajectoryRow } from "./trajectory";
import { type CareerWeek, weekStarted } from "./weeks";

export { championRoster, finalPlacings } from "./history";

// Projections of a career (plan 13, R1 and R2, #731): honours, player and
// team stat sums per season and competition (plan 42, E5), head-to-head and
// the manager's trajectory and world ranking, as a fold of its facts. The
// store adds the rows of each command to its `projections_*` tables, and can
// drop them and fold every fact again.

/** The only facts that change a projection; the store reads just these. */
export const PROJECTED_FACTS = [
	...MOVE_FACTS,
	"career.created",
	"career.objectiveResolved",
	"career.managerHired",
	"career.managerLeft",
	"career.offerAccepted",
	"career.sacked",
	"season.created",
	"match.ended",
	"competition.seriesPending",
	"competition.seriesRecorded",
	"competition.stageFinished",
] as const;

/** What the fold keeps between commands: the season being played. */
export interface ProjectionContext {
	/** The club the career manages. */
	readonly team: string;
	/** The day of the season of the last series recorded, or of the user's that waits. */
	readonly day: number;
	/** `null` between `career.created` and the first season. */
	readonly year: number | null;
	/** The last stage of each competition: its first place wins the title. */
	readonly finals: Readonly<Record<string, string>>;
	/** Latest series MVP for each unfinished knockout final stage. */
	readonly candidates: Readonly<Record<string, Honour["mvp"]>>;
	/**
	 * The club's head coach, once the user has changed its staff; `null` once
	 * they are sacked, as its AI holds the posts for good.
	 */
	readonly coach?: CoachPost | null | undefined;
	/**
	 * The games of a series not recorded yet, summed: they count in the
	 * competition of the `competition.seriesRecorded` that follows them (J2).
	 * Absent when there are none.
	 */
	readonly pending?: PendingGames | undefined;
	readonly ranking?: RankingContext | undefined;
	/** The week its facts have reached, which the news are read by. */
	readonly week?: number | undefined;
}

export interface Projections {
	readonly rankingSeries: Readonly<RankingProjection["series"]>;
	readonly rankingWeeks: Readonly<RankingProjection["weeks"]>;
	readonly honours: readonly Honour[];
	readonly placings: readonly Placing[];
	readonly moves: readonly Move[];
	readonly rosters: readonly Roster[];
	readonly players: readonly PlayerStats[];
	readonly teams: readonly TeamStats[];
	readonly headToHead: readonly HeadToHead[];
	readonly trajectory: readonly TrajectoryRow[];
	readonly managers: readonly ManagerRow[];
	/** The first fact of each week, to read only that week later (plan 22). */
	readonly weeks: readonly CareerWeek[];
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
 * them, which closes a ranking week before the next series (P2).
 */
export function projectFacts(
	context: ProjectionContext | null,
	facts: readonly Fact[],
	ratings: readonly RankingTeam[] = [],
	reached?: number,
): { context: ProjectionContext | null; rows: Projections } {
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
	const weeks: CareerWeek[] = [];
	const totals = new SeriesTotals();
	function record(
		state: ProjectionContext,
		year: number,
		recorded: SeriesRecorded,
	) {
		const { competition, stage, day, winner } = recorded;
		const series = waiting.take();
		totals.add(year, recorded, series);
		if (
			state.finals[competition] !== stage ||
			!Object.hasOwn(state.candidates, competition)
		)
			return { ...state, day };
		const mvp = mvpOf(
			series.games.map((g) => g.lines),
			winner,
		);
		return {
			...state,
			day,
			candidates: { ...state.candidates, [competition]: mvp },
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
		if (state.finals[competition] !== stage || !first) return state;
		const { [competition]: candidate, ...candidates } = state.candidates;
		const mvp = candidate?.team === first.team ? candidate : null;
		honours.push({
			year,
			competition,
			team: first.team,
			position: fact.position,
			mvp,
		});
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
				candidates: {},
			};
		else if (current) {
			current = step(current, fact);
			const started = weekStarted(fact, current.year, current.week);
			if (started) {
				weeks.push(started);
				current = { ...current, week: started.week };
			}
		}
	}
	if (reached !== undefined) ranking.reach(reached);
	return {
		context: current && {
			...current,
			pending: waiting.toPending(),
			ranking: ranking.context(),
		},
		rows: {
			rankingSeries: ranking.series,
			rankingWeeks: ranking.weeks,
			honours,
			moves,
			placings,
			...totals.rows(),
			trajectory,
			managers,
			weeks,
		},
	};
}
