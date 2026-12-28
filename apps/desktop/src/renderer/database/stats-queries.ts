import { CONTRACT_VERSION, type Role } from "@rift-legends/contracts";
import { useMemo } from "react";
import type { CoreFact } from "../../shared/bridge";
import { useCareerSession } from "../careers/career-session";
import { useCoreQuery } from "../core";
import { useDraftSession } from "../draft/session";
import { LEAGUES } from "../draft/setup-screen";
import type { StatSeason } from "./stat-text";

// Where the screens read the pro stats (plan 42, §3.6): a career's session
// answers `career.stats` and `career.leaders` for its seasons and last real
// one; outside a career, the Database's own session answers only last season
// (`content.previousStats`, `content.previousLeaders`; R12).

export interface StatsSource {
	readonly sessionId: number;
	/** Inside a career, its session; outside, the Database's own. */
	readonly career: boolean;
}

/** The stats source of the screen: needs a `DraftSessionProvider`. */
export function useStatsSource(): StatsSource {
	const { sessionId } = useDraftSession();
	const career = useCareerSession() !== null;
	return useMemo(() => ({ sessionId, career }), [sessionId, career]);
}

const never = () => false;
/** A game played changes a career season's stats. */
const played = (fact: CoreFact) => fact.type === "match.ended";
const affectedBy = (season: StatSeason) =>
	season === "previous" ? never : played;

/**
 * The seasons a screen offers: the career's, newest first, then last season.
 * `current` is the career's season (`null` outside one); `competitions` are
 * its leagues and internationals, leagues in the usual order.
 */
export function useStatSeasons(source: StatsSource) {
	const query = {
		v: CONTRACT_VERSION,
		sessionId: source.sessionId,
		params: {},
	} as const;
	const overview = useCoreQuery(
		{ ...query, kind: "season.overview" },
		{ affectedBy: never, enabled: source.career },
	);
	const trajectory = useCoreQuery(
		{ ...query, kind: "career.trajectory" },
		{ affectedBy: never, enabled: source.career },
	);
	const failure = source.career ? failedQuery(overview, trajectory) : undefined;
	const seasons = useMemo(() => {
		const current = source.career ? (overview.data?.year ?? null) : null;
		const years = new Set<number>(current === null ? [] : [current]);
		for (const { year } of trajectory.data?.stints ?? [])
			if (current !== null && year <= current) years.add(year);
		const rank = (id: string) =>
			LEAGUES.includes(id) ? LEAGUES.indexOf(id) : LEAGUES.length;
		return {
			current,
			seasons: [...[...years].sort((a, b) => b - a), "previous"] as const,
			competitions: (overview.data?.competitions ?? [])
				.map(({ id }) => id)
				.sort((a, b) => rank(a) - rank(b)),
			/** Outside a career there is nothing to wait for. */
			ready: !source.career || overview.data !== undefined,
		};
	}, [source.career, overview.data, trajectory.data]);
	return { ...seasons, failure };
}

/** The active query for the lines of `players` in `season`. */
export function useSeasonStats(
	source: StatsSource,
	season: StatSeason,
	players: readonly string[],
	enabled = true,
) {
	const base = { v: CONTRACT_VERSION, sessionId: source.sessionId } as const;
	const inCareer = useCoreQuery(
		{
			...base,
			kind: "career.stats",
			params: { season, players: [...players] },
		},
		{ affectedBy: affectedBy(season), enabled: enabled && source.career },
	);
	const outside = useCoreQuery(
		{
			...base,
			kind: "content.previousStats",
			params: { players: [...players] },
		},
		{ affectedBy: never, enabled: enabled && !source.career },
	);
	return source.career ? inCareer : outside;
}

/** The players of a league with the minimum of games; `undefined` while they load. */
export function useStatLeaders(
	source: StatsSource,
	season: StatSeason,
	league: string,
	role: Role | null,
	view: "players" | "teams",
) {
	const base = { v: CONTRACT_VERSION, sessionId: source.sessionId } as const;
	const filter = {
		league,
		view,
		...(view === "players" && role !== null && { role }),
	};
	const inCareer = useCoreQuery(
		{ ...base, kind: "career.leaders", params: { season, ...filter } },
		{ affectedBy: affectedBy(season), enabled: source.career },
	);
	const outside = useCoreQuery(
		{ ...base, kind: "content.previousLeaders", params: filter },
		{ affectedBy: never, enabled: !source.career },
	);
	const query = source.career ? inCareer : outside;
	const leaders = query.data;
	return {
		lines:
			leaders === undefined
				? undefined
				: leaders?.view === "players"
					? leaders.lines
					: [],
		teams: leaders?.view === "teams" ? leaders.lines : undefined,
		failure: failedQuery(query),
	};
}

/**
 * The year of last season, read with one player's lines (`probe`); `null`
 * for a career created before it (#1331) and while it loads.
 */
export function usePreviousYear(
	source: StatsSource,
	probe: string | undefined,
) {
	const stats = useSeasonStats(
		source,
		"previous",
		probe === undefined ? [] : [probe],
		probe !== undefined,
	);
	return { year: stats.data?.year ?? null, failure: failedQuery(stats) };
}

/** The user's team in a career, `undefined` outside one or while it loads. */
export function useCareerTeam(source: StatsSource) {
	const overview = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: source.sessionId,
			params: {},
		},
		{ affectedBy: never, enabled: source.career },
	);
	return {
		team: source.career ? overview.data?.team : undefined,
		failure: source.career ? failedQuery(overview) : undefined,
	};
}

interface StatsQuery {
	error: Error | null;
	refetch: () => Promise<unknown>;
}

export function failedQuery(...queries: StatsQuery[]) {
	for (const { error, refetch } of queries)
		if (error) return { error, refetch };
	return undefined;
}
