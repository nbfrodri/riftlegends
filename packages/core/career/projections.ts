import type { Fact } from "../server/dispatcher";

// Projections of a career (plan 13, R1 and R2, #731): honours, player stats
// per season and head-to-head, as a fold of its facts. The store adds the
// rows of each command to its `projections_*` tables, and can drop them and
// fold every fact again.

/** The only facts that change a projection; the store reads just these. */
export const PROJECTED_FACTS = [
	"season.created",
	"match.ended",
	"competition.seriesRecorded",
	"competition.stageFinished",
] as const;

/** What the fold keeps between commands: the season being played. */
export interface ProjectionContext {
	readonly year: number;
	/** The last stage of each competition: its first place wins the title. */
	readonly finals: Readonly<Record<string, string>>;
}

export interface Honour {
	readonly year: number;
	readonly competition: string;
	readonly team: string;
}

/** A player's games with one champion in one season; everything is a sum. */
export interface PlayerStats {
	readonly year: number;
	readonly player: string;
	readonly champion: string;
	readonly games: number;
	readonly wins: number;
	readonly kills: number;
	readonly deaths: number;
	readonly assists: number;
	readonly gold: number;
	readonly damage: number;
	/** Sum of the shares, per 10,000 each game. */
	readonly participation: number;
	readonly vision: number;
	/** Sum of the game ratings. */
	readonly rating: number;
	/** Sum of the game durations. */
	readonly seconds: number;
}

/** Series and games two teams won against each other; `teams` in sorted order. */
export interface HeadToHead {
	readonly year: number;
	readonly teams: readonly [string, string];
	readonly series: readonly [number, number];
	readonly games: readonly [number, number];
}

export interface Projections {
	readonly honours: readonly Honour[];
	readonly players: readonly PlayerStats[];
	readonly headToHead: readonly HeadToHead[];
}

type Pair<T> = readonly [T, T];

interface SeasonCreated {
	year: number;
	competitions: { id: string; stages: { id: string }[] }[];
}
interface StageFinished {
	competition: string;
	stage: string;
	standings: { team: string; rank: number }[];
}
interface MatchEnded {
	winner: string;
	duration: number;
	players: (Omit<PlayerStats, "year" | "games" | "wins" | "seconds"> & {
		team: string;
	})[];
}
interface SeriesRecorded {
	teams: Pair<string>;
	score: Pair<number>;
}

const SUMS = [
	"kills",
	"deaths",
	"assists",
	"gold",
	"damage",
	"participation",
	"vision",
	"rating",
] as const;

/**
 * Folds `facts` on from `context` (`null` before the first season). Returns
 * the context after them and the rows they add, one per key: the store adds
 * them to its tables.
 */
export function projectFacts(
	context: ProjectionContext | null,
	facts: readonly Fact[],
): { context: ProjectionContext | null; rows: Projections } {
	let current = context;
	const honours: Honour[] = [];
	const players = new Map<string, PlayerStats>();
	const headToHead = new Map<string, HeadToHead>();
	const season = (fact: Fact) => {
		if (!current)
			throw new Error(`${fact.type} at ${fact.position} is outside a season`);
		return current;
	};
	for (const fact of facts) {
		if (fact.type === "season.created") {
			const { year, competitions } = fact as unknown as SeasonCreated;
			const finals = Object.fromEntries(
				competitions.map(({ id, stages }) => [id, stages.at(-1)?.id ?? ""]),
			);
			current = { year, finals };
		} else if (fact.type === "competition.stageFinished") {
			const { year, finals } = season(fact);
			const { competition, stage, standings } =
				fact as unknown as StageFinished;
			const first = standings.find(({ rank }) => rank === 1);
			if (finals[competition] === stage && first)
				honours.push({ year, competition, team: first.team });
		} else if (fact.type === "match.ended") {
			const { year } = season(fact);
			const {
				winner,
				duration,
				players: lines,
			} = fact as unknown as MatchEnded;
			for (const line of lines) {
				const key = JSON.stringify([year, line.player, line.champion]);
				const before = players.get(key);
				const won = line.team === winner ? 1 : 0;
				const row = {
					year,
					player: line.player,
					champion: line.champion,
					games: (before?.games ?? 0) + 1,
					wins: (before?.wins ?? 0) + won,
					seconds: (before?.seconds ?? 0) + duration,
				} as Record<string, number | string>;
				for (const sum of SUMS) row[sum] = (before?.[sum] ?? 0) + line[sum];
				players.set(key, row as unknown as PlayerStats);
			}
		} else if (fact.type === "competition.seriesRecorded") {
			const { year } = season(fact);
			const recorded = fact as unknown as SeriesRecorded;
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
	return {
		context: current,
		rows: {
			honours,
			players: [...players.values()],
			headToHead: [...headToHead.values()],
		},
	};
}
