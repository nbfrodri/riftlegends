import { isSavedCareerState } from "@rift-legends/contracts";
import { nextSlot } from "../competition/season-views";
import type { Fact } from "../server/dispatcher";
import type { EndedGame } from "../stats/sums";
import {
	type RankingContext,
	RankingProjection,
	type RankingSeason,
	type RankingTeam,
} from "./ranking-projection";
import type { CareerSeason } from "./saved-season";
import {
	addPlayerInto,
	addTeamInto,
	type PendingGames,
	type PlayerStats,
	playerKey,
	type TeamStats,
	WaitingGames,
} from "./stat-rows";
import { readState } from "./state-json";

// Projections of a career (plan 13, R1 and R2, #731): honours, player and
// team stat sums per season and competition (plan 42, E5), head-to-head and
// the manager's trajectory and world ranking, as a fold of its facts. The store adds the
// rows of each command to its `projections_*` tables, and can drop them and
// fold every fact again.

/** The only facts that change a projection; the store reads just these. */
export const PROJECTED_FACTS = [
	"career.created",
	"career.objectiveResolved",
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
	/** The club the career manages, `null` for a season with no career. */
	readonly team: string | null;
	/** The day of the season reached by the last series recorded. */
	readonly day: number;
	/** `null` between `career.created` and the first season. */
	readonly year: number | null;
	/** The last stage of each competition: its first place wins the title. */
	readonly finals: Readonly<Record<string, string>>;
	/**
	 * The games of a series not recorded yet, summed: they count in the
	 * competition of the `competition.seriesRecorded` that follows them (J2).
	 * Absent when there are none.
	 */
	readonly pending?: PendingGames | undefined;
	readonly ranking?: RankingContext | undefined;
}

interface Honour {
	readonly year: number;
	readonly competition: string;
	readonly team: string;
}

/** Series and games two teams won against each other; `teams` in sorted order. */
interface HeadToHead {
	readonly year: number;
	readonly teams: readonly [string, string];
	readonly series: readonly [number, number];
	readonly games: readonly [number, number];
}

/**
 * One step of the manager's trajectory (plan 14 §6, Y1): arriving at a club,
 * a stage the club finished, an objective resolved or a sacking. `day` is the
 * season day reached. Appended in the order of the facts.
 */
export type TrajectoryRow =
	| {
			readonly kind: "arrived";
			readonly year: number;
			readonly team: string;
			readonly day: number;
	  }
	| {
			readonly kind: "result";
			readonly year: number;
			readonly team: string;
			readonly competition: string;
			readonly stage: string;
			readonly rank: number;
	  }
	| {
			readonly kind: "objective";
			readonly year: number;
			readonly team: string;
			readonly met: boolean;
	  }
	| {
			readonly kind: "sacked";
			readonly year: number;
			readonly team: string;
			readonly day: number;
			readonly reason: string;
	  };

export interface Projections {
	readonly rankingSeries: Readonly<RankingProjection["series"]>;
	readonly rankingWeeks: Readonly<RankingProjection["weeks"]>;
	readonly honours: readonly Honour[];
	readonly players: readonly PlayerStats[];
	readonly teams: readonly TeamStats[];
	readonly headToHead: readonly HeadToHead[];
	readonly trajectory: readonly TrajectoryRow[];
}

type Pair<T> = readonly [T, T];

interface StageFinished {
	competition: string;
	stage: string;
	standings: { team: string; rank: number }[];
}
interface SeriesRecorded {
	competition: string;
	day: number;
	teams: Pair<string>;
	score: Pair<number>;
}

type WithSeason = { readonly season: CareerSeason };

/**
 * The season day a career is at, the one its season overview shows: the day
 * of the next series to play. None before the career or after its last day.
 */
export const dayReached = ({ career }: { career?: WithSeason }) => {
	const season = career?.season.season;
	return season && nextSlot(season)?.day;
};

/**
 * Exports and pre-v5 projections have no cached day. The saved season
 * retains everything nextSlot reads, even without content and records.
 * The host still validates the full save on load.
 */
export function savedDayReached(json: string) {
	try {
		const saved = readState(json);
		if (!isSavedCareerState(saved)) return undefined;
		// The stage graph and calendar are opaque to the save schema.
		const day = dayReached({ career: saved as unknown as WithSeason });
		return Number.isSafeInteger(day) ? day : undefined;
	} catch {
		// The store also accepts opaque states that are not saved careers.
		return undefined;
	}
}

const withoutPending = ({
	pending: _,
	...rest
}: ProjectionContext): ProjectionContext => rest;

/**
 * Folds `facts` on from `context` (`null` before the first season). Returns
 * the context after them and the rows they add, one per key: the store adds
 * them to its tables. `reached` is the season day the career is at after
 * them, which closes a ranking week before the next series (P2).
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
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
	let current = context && withoutPending(context);
	// The club of the career, which a season created before it cannot know.
	let team = context?.team ?? null;
	const trajectory: TrajectoryRow[] = [];
	const honours: Honour[] = [];
	const players = new Map<string, PlayerStats>();
	const teamRows = new Map<string, TeamStats>();
	const headToHead = new Map<string, HeadToHead>();
	for (const fact of facts) {
		if (fact.type === "career.created") {
			team = String((fact as unknown as { team: string }).team);
			// Kept in the context, so a batch that ends before the first season
			// still hands the club on.
			current = current
				? { ...current, team }
				: { team, day: 0, year: null, finals: {} };
			continue;
		}
		if (fact.type === "season.created") {
			const season = fact as unknown as RankingSeason;
			const { year, competitions } = season;
			const finals = Object.fromEntries(
				competitions.map(({ id, stages }) => [id, stages.at(-1)?.id ?? ""]),
			);
			current = { team, day: 0, year, finals };
			waiting.clear();
			if (team) {
				ranking.start(season, ratings);
				trajectory.push({ kind: "arrived", year, team, day: 0 });
			}
			continue;
		}
		// A quick-draft series belongs to no season.
		if (!current || current.year === null) continue;
		const { year } = current as ProjectionContext & { year: number };
		ranking.apply(fact);
		if (fact.type === "career.offerAccepted") {
			const { to } = fact as unknown as { to: string };
			team = to;
			current = { ...current, team };
			trajectory.push({ kind: "arrived", year, team, day: current.day });
		} else if (fact.type === "career.sacked") {
			const { reason } = fact as unknown as { reason: string };
			if (team)
				trajectory.push({
					kind: "sacked",
					year,
					team,
					day: current.day,
					reason,
				});
		} else if (fact.type === "career.objectiveResolved") {
			const { met } = fact as unknown as { met: boolean };
			if (team) trajectory.push({ kind: "objective", year, team, met });
		} else if (fact.type === "competition.stageFinished") {
			const { finals } = current;
			const { competition, stage, standings } =
				fact as unknown as StageFinished;
			const first = standings.find(({ rank }) => rank === 1);
			if (finals[competition] === stage && first)
				honours.push({ year, competition, team: first.team });
			const own = standings.find((row) => row.team === team);
			if (team && own)
				trajectory.push({
					kind: "result",
					year,
					team,
					competition,
					stage,
					rank: own.rank,
				});
		} else if (fact.type === "match.ended") {
			// Every game of a season is part of a series that records itself
			// (`recordSeries`). A new source of games (scrims, plan 20, #1489)
			// must record its own series or be filtered here; otherwise its
			// games wait and land in the next series' competition.
			waiting.add(fact as unknown as EndedGame);
		} else if (fact.type === "competition.seriesRecorded") {
			const recorded = fact as unknown as SeriesRecorded;
			current = { ...current, day: recorded.day };
			const { competition } = recorded;
			const series = waiting.take();
			for (const row of series.players) {
				const key = JSON.stringify([year, competition, playerKey(row)]);
				const before = players.get(key);
				if (before) addPlayerInto(before, row);
				else players.set(key, { year, competition, ...row });
			}
			for (const row of series.teams) {
				const key = JSON.stringify([year, competition, row.team]);
				const before = teamRows.get(key);
				if (before) addTeamInto(before, row);
				else teamRows.set(key, { year, competition, ...row });
			}
			const flip = recorded.teams[0] > recorded.teams[1];
			const order = <T>([a, b]: Pair<T>): Pair<T> => (flip ? [b, a] : [a, b]);
			const teams = order(recorded.teams);
			const score = order(recorded.score);
			const key = JSON.stringify([year, ...teams]);
			const before = headToHead.get(key);
			const [seriesA, seriesB] = before?.series ?? [0, 0];
			const [gamesA, gamesB] = before?.games ?? [0, 0];
			headToHead.set(key, {
				year,
				teams,
				series:
					score[0] > score[1] ? [seriesA + 1, seriesB] : [seriesA, seriesB + 1],
				games: [gamesA + score[0], gamesB + score[1]],
			});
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
			players: [...players.values()],
			teams: [...teamRows.values()],
			headToHead: [...headToHead.values()],
			trajectory,
		},
	};
}
