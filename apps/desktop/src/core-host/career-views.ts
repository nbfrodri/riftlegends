import type {
	CareerHeadToHead,
	CareerManagerNews,
	CareerNews,
	CareerNewsSeason,
	CareerPlayerHonours,
	CareerPlayerRecords,
	CareerTrajectory,
	KeptMail,
	MailCursor,
	NewsWeekRef,
	SeasonStats,
	StatLeaders,
} from "@rift-legends/contracts";
import {
	type CareerState,
	careerNews,
	careerNewsSeason,
	careerRecord,
	keptMail,
	type LeadersFilter,
	MARKET_LOG_FACTS,
	managerNews,
	managerTrajectory,
	marketClosed,
	marketLogStart,
	marketMoves,
	playerStatLines,
	popularity,
	popularityCourse,
	previousLeaders,
	previousStats,
	type Session,
	statLeaders,
	teamStatLines,
	todayPopularity,
	trajectory,
} from "@rift-legends/core";
import type { CareerStore } from "@rift-legends/persistence";

// The career queries the host answers from the projections a career's file
// keeps (plan 13, #731), which the core never sees.

/** A career session: its state and, once it has a career, its file. */
export interface OpenCareer {
	readonly session: Session<CareerState>;
	readonly store?: CareerStore | undefined;
}

/**
 * `career.headToHead` (plan 14, S1): the season's series and games of the
 * user's team against `opponent`, from the projection the file keeps (#731).
 */
export function headToHead(
	{ session, store }: OpenCareer,
	opponent: string,
): CareerHeadToHead | null {
	const career = session.state.career;
	const year = career?.season.season?.year;
	if (!career || !store || year === undefined) return null;
	const { team } = career;
	const row = store.headToHead(year, team, opponent);
	if (!row) return { year, series: [0, 0], games: [0, 0] };
	const mine = row.teams.indexOf(team);
	const theirs = 1 - mine;
	return {
		year,
		series: [row.series[mine] ?? 0, row.series[theirs] ?? 0],
		games: [row.games[mine] ?? 0, row.games[theirs] ?? 0],
	};
}

/**
 * `career.playerRecords` (#764): wins and losses of each of `players` with
 * each champion, over every season, from the player projection (#731).
 */
export function playerRecords(
	{ session, store }: OpenCareer,
	players: readonly string[],
): CareerPlayerRecords | null {
	if (!session.state.career || !store) return null;
	const rows = new Map<string, CareerPlayerRecords[number]>();
	for (const { player, champion, games, wins } of store.playerStats(players)) {
		const key = `${player}\u0000${champion}`;
		const row = rows.get(key) ?? { player, champion, won: 0, lost: 0 };
		rows.set(key, {
			...row,
			won: row.won + wins,
			lost: row.lost + games - wins,
		});
	}
	return [...rows.values()];
}

/** `career.playerHonours` (plan 27, R1 to R3; plan 16, U2; #2016). */
export function playerHonours(
	{ session, store }: OpenCareer,
	player: string,
): CareerPlayerHonours | null {
	const { career } = session.state;
	if (!career || !store) return null;
	const past = careerRecord(career, player, store.recordRows(player));
	if (!past) return null;
	const { real, record } = past;
	const { starterYears, peakLevel } = record;
	return {
		real,
		career: past.career,
		today: todayPopularity(past.won, past),
		course: popularityCourse(past),
		popularity: { ...popularity(record), starterYears, peakLevel },
	};
}

/**
 * `career.trajectory`: the user's from its projection (plan 14 §6, Y1), or
 * the one of the AI manager `id` from who held each club (plan 52, V1).
 */
export function careerTrajectory(
	{ session, store }: OpenCareer,
	id?: string,
): CareerTrajectory | null {
	const { career } = session.state;
	if (!career || !store) return null;
	if (id === undefined) return trajectory(store.trajectoryRows());
	const manager = career.managers.find((known) => known.id === id);
	return manager
		? managerTrajectory(
				manager,
				career.managers,
				store.managerRows(id, manager.team),
			)
		: null;
}

/** `career.managerNews` (plan 52, V3): from who took and lost each AI club. */
export function careerManagerNews({
	session,
	store,
}: OpenCareer): CareerManagerNews {
	const { career } = session.state;
	if (!career || !store) return [];
	const clubs = store
		.trajectoryRows()
		.trajectory.flatMap((row) => (row.kind === "arrived" ? [row.team] : []));
	return managerNews(career, store.managers(), clubs);
}

/** `career.news` (plan 22): a week that is over, from only its own facts. */
export function weekNews(
	{ session, store }: OpenCareer,
	at?: NewsWeekRef,
): CareerNews | null {
	const { career } = session.state;
	return career && store ? careerNews(career, store, at) : null;
}

/** `career.keptMail` (plan 56): a page, from only the facts of its messages. */
export function readableMail(
	{ session, store }: OpenCareer,
	before?: MailCursor,
): KeptMail | null {
	return store
		? keptMail(session.state, store, session.position, before)
		: null;
}

/** `career.newsSeason`: how much each week of a season told. */
export function seasonNews(
	{ session, store }: OpenCareer,
	year?: number,
): CareerNewsSeason | null {
	const { career } = session.state;
	return career && store ? careerNewsSeason(career, store, year) : null;
}

/** The facts since the market's window opened, which its log is told from. */
function marketLog({ session, store }: OpenCareer) {
	const start = marketLogStart(session.state);
	return start && store ? store.factsSince(start, MARKET_LOG_FACTS) : [];
}

/** `market.closed` (plan 17, G1). */
export const closedNegotiations = (open: OpenCareer) =>
	marketClosed(open.session.state, marketLog(open));

/** `market.moves` (plan 17, V1). */
export const windowMoves = (open: OpenCareer) =>
	marketMoves(open.session.state, marketLog(open));

type Career = NonNullable<CareerState["career"]>;
type StatSeason = number | "previous";

/** The competitions of the career's formats that are no league (P4). */
const internationals = (career: Career) =>
	new Set(
		(career.season.season?.formats ?? [])
			.filter(({ kind }) => kind === "international")
			.map(({ id }) => id),
	);

/**
 * `career.stats` (plan 42, E6, H1 and H3): the lines of `players` in the
 * season `year`, each ranked in its cohort, which is read whole; the previous
 * season comes from the career's content copy.
 */
export function careerStats(
	{ session, store }: OpenCareer,
	season: StatSeason,
	players: readonly string[],
): SeasonStats | null {
	const { career } = session.state;
	if (!career || !store) return null;
	if (season === "previous")
		return previousStats(career.content.previousSeason, players);
	const cohorts = new Map(
		store
			.statSums(season, { players })
			.map(({ league, role }) => [`${league}\u0000${role}`, { league, role }]),
	);
	const rows = [...cohorts.values()].flatMap(({ league, role }) =>
		store.statSums(season, { competition: league, role }),
	);
	const asked = new Set(players);
	return {
		year: season,
		lines: playerStatLines(rows, internationals(career)).filter(({ player }) =>
			asked.has(player),
		),
	};
}

/**
 * `career.leaders` (plan 42, E6, H2): the players or teams of a league in a
 * season with the minimum of games.
 */
export function careerLeaders(
	{ session, store }: OpenCareer,
	season: StatSeason,
	filter: LeadersFilter,
): StatLeaders | null {
	const { career } = session.state;
	if (!career || !store) return null;
	if (season === "previous")
		return previousLeaders(career.content.previousSeason, filter);
	const { league, role, view } = filter;
	if (view === "teams")
		return {
			year: season,
			view,
			lines: statLeaders(teamStatLines(store.teamSums(season, league))),
		};
	const rows = store.statSums(season, { competition: league, role });
	return {
		year: season,
		view,
		lines: statLeaders(playerStatLines(rows, internationals(career))),
	};
}
