import type { AiManager, PastResult } from "@rift-legends/contracts";
import { FICTIONAL_YEAR } from "../competition/exhibition";
import { clubYearsOf } from "../content/club-years";
import { max, min } from "../math/int";
import { groupBy } from "./awards";
import type { Career, CareerState } from "./career";
import { honourEvent } from "./finals";
import { leagueDays } from "./league-days";
import { managerTrajectory } from "./manager-history";
import { managerIndex } from "./managers";
import { type CareerRows, careerRecord, NO_ROWS } from "./player-record";
import type { Projections } from "./projections";
import { openingRanking } from "./ranking-projection";
import { trajectory } from "./trajectory";

// What a command reads of the career's past (plan 55, §5; #2085): the world
// ranking, the awards of a player and the clubs of a player or a manager. The
// state does not keep it, so the host reads it from the career's file.
//
// All of it is as it was when the day before `before` closed. The file only has
// the commands already saved: read up to the last one, a day played in two
// commands would tell something else than the same day played in one.

/** A day of a season. */
export interface SeasonDay {
	readonly year: number;
	readonly day: number;
}

/** What the career's file tells of before a day. */
export interface PastRows {
	/** The points of every club, or `undefined` before the first season. */
	rankingPoints(): ReadonlyMap<string, number> | undefined;
	/** The rows of the competitions the player played that had ended. */
	recordRows(player: string): CareerRows;
	/** Who held each club, and how those of the manager, now at `team`, did. */
	managerRows(
		manager: string,
		team: string | null,
	): Pick<Projections, "managers" | "placings" | "honours">;
	/** The clubs the user arrived at and left, and who won each competition. */
	trajectoryRows(): Pick<Projections, "trajectory" | "honours">;
}

/** What a command can read of the career's file: the state does not keep it. */
export interface CareerReads {
	/** The players.developed payload of a season, if anyone changed. */
	readonly developed?: (year: number) => unknown;
	/**
	 * What everyone has won in the career, read when a preseason or a value asks
	 * for it: the projections of its file, which the state does not keep (#2017).
	 * Without it, the squads move no fans and nothing won in the career moves a
	 * value. Each starting year keeps its rows until a competition ends (#2020).
	 */
	readonly recordRows?: (fromYear?: number) => CareerRows;
	/**
	 * What the career's file tells of before a day, for `career-past`: never what
	 * today has already saved (plan 55, K3; #2085). Without it, nobody has a past
	 * in the career.
	 */
	readonly past?: (before: SeasonDay) => PastRows;
}

type Title = Pick<PastResult, "year" | "event" | "competition">;

/** What somebody has been in a club, over all their stays. */
interface ClubPast {
	readonly club: string;
	/** The seasons whose league they played a day of in the club, or could. */
	readonly years: readonly number[];
	readonly titles: readonly Title[];
}

/** A stay of a season in a club: after the day `after`, `until` that one. */
interface Stay extends Pick<ClubPast, "club"> {
	readonly year: number;
	readonly after: number;
	readonly until: number;
}

/** The bounds of a stay that a season opens or closes. */
const [OPENING, CLOSING] = [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER];

/** The points of the world ranking of every club. */
export function worldPoints(
	{ setup, career }: CareerState,
	before: SeasonDay,
): ReadonlyMap<string, number> {
	const points = setup.past?.(before).rankingPoints();
	if (points) return points;
	const season = career?.season.season;
	if (!season) return new Map();
	const opening = openingRanking(
		[...season.graph.teams.values()],
		season.content.match.teams,
	);
	return new Map(opening.map(({ team, points }) => [team, points]));
}

/** Whether the league of the club had played a day of the stay. */
function hasPlayed(
	{ season }: Career["season"],
	{ club, year, after, until }: Stay,
	before: SeasonDay,
) {
	const league = season?.graph.teams.get(club)?.competition;
	if (!season || year > before.year) return false;
	const { first, last } = leagueDays(season, league, year);
	const closed = year < before.year ? last : min(last, before.day - 1);
	return max(first, after + 1) <= min(closed, until);
}

/** The clubs of these years and titles: those with a season first. */
function clubsOf(
	years: readonly { readonly club: string; readonly year: number }[],
	titles: readonly (Title & { readonly club: string })[],
): ClubPast[] {
	const yearsIn = groupBy(years, ({ club }) => club);
	const titlesIn = groupBy(titles, ({ club }) => club);
	return [...new Set([...yearsIn.keys(), ...titlesIn.keys()])].map((club) => ({
		club,
		years: [...new Set(yearsIn.get(club)?.map(({ year }) => year))],
		titles: (titlesIn.get(club) ?? []).map(({ year, event, competition }) => ({
			year,
			event,
			competition,
		})),
	}));
}

const recordBefore = (
	{ setup }: CareerState,
	career: Career,
	player: string,
	before: SeasonDay,
) =>
	careerRecord(
		career,
		player,
		setup.past?.(before).recordRows(player) ?? NO_ROWS,
	);

/** The awards of a player: the real ones of before the career and its own. */
export function playerAwards(
	state: CareerState,
	player: string,
	before: SeasonDay,
) {
	const { career } = state;
	if (!career) return [];
	return recordBefore(state, career, player, before)?.won.awards ?? [];
}

/** The stays of a player in the career: its moves are in the state. */
function playerStays(
	career: Career,
	player: string,
	home: string,
	before: SeasonDay,
) {
	const moves = career.clubMoves.get(player) ?? [];
	const stays: Stay[] = [];
	let club: string | null = home;
	for (let year = firstYear(career); year <= before.year; year++) {
		let after = OPENING;
		for (const { day, to } of moves.filter((move) => move.year === year)) {
			if (club !== null) stays.push({ club, year, after, until: day });
			club = to;
			after = day;
		}
		if (club !== null) stays.push({ club, year, after, until: CLOSING });
	}
	return stays;
}

const firstYear = ({ content }: Career) => content.season ?? FICTIONAL_YEAR;

/**
 * The clubs of a player. Of before the career, the content only knows since
 * when he was at the club he starts in, and the clubs of his titles.
 */
export function playerClubs(
	state: CareerState,
	player: string,
	before: SeasonDay,
): ClubPast[] {
	const { career } = state;
	const home = career?.content.content.players.find(
		({ id }) => id === player,
	)?.team;
	if (!career || home === undefined) return [];
	const first = firstYear(career);
	const since =
		clubYearsOf(career.set).find(
			(row) => row.id === player && row.team === home,
		)?.since ?? first;
	const real = Array.from({ length: max(0, first - since) }, (_, i) => ({
		club: home as string,
		year: since + i,
	}));
	const played = playerStays(career, player, home, before).filter((stay) =>
		hasPlayed(career.season, stay, before),
	);
	const won = recordBefore(state, career, player, before);
	return clubsOf(
		[...real, ...played],
		[...(won?.real?.titles ?? []), ...(won?.career.titles ?? [])],
	);
}

/** The clubs a trajectory goes through, with what each won meanwhile. */
function clubsIn(
	session: Career["season"],
	{ stints }: Pick<ReturnType<typeof managerTrajectory>, "stints">,
	before: SeasonDay,
) {
	const { season } = session;
	const stays = stints.map(({ team: club, year, from: after, to }) => ({
		club,
		year,
		after: after ?? OPENING,
		until: to ?? CLOSING,
	}));
	const titles = stints.flatMap(({ team: club, year, trophies }) =>
		trophies.flatMap((competition) => {
			const event = season && honourEvent(season.graph, competition);
			return event ? [{ club, year, event, competition }] : [];
		}),
	);
	return clubsOf(
		stays.filter((stay) => hasPlayed(session, stay, before)),
		titles,
	);
}

/**
 * Whether the club the state gives a manager no saved fact moves is another
 * than the one he started in: he took it by the command in play. What he did
 * before is only known once it is saved.
 */
const isHiredToday = (
	manager: AiManager,
	managers: readonly AiManager[],
	rows: Projections["managers"],
) =>
	!rows.some((row) => row.kind !== "season" && row.manager === manager.id) &&
	(managerIndex(manager) >= manager.since * 100 ||
		managers.some(({ since }) => since < manager.since));

/** The clubs of the AI manager `id`. */
export function managerClubs(
	{ setup, career }: CareerState,
	id: string,
	before: SeasonDay,
): ClubPast[] {
	const manager = career?.managers.find((known) => known.id === id);
	const rows = manager && setup.past?.(before).managerRows(id, manager.team);
	if (!career || !rows || isHiredToday(manager, career.managers, rows.managers))
		return [];
	const told = managerTrajectory(manager, career.managers, rows);
	return clubsIn(career.season, told, before);
}

/** The clubs of the user. */
export function userClubs(
	{ setup, career }: CareerState,
	before: SeasonDay,
): ClubPast[] {
	const rows = setup.past?.(before).trajectoryRows();
	return career && rows ? clubsIn(career.season, trajectory(rows), before) : [];
}
