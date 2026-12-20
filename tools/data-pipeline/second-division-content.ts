import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { bridgePairs, levelIn } from "./bridge-players.ts";
import { leagueMemberExceptions } from "./league-members.ts";
import {
	type DivisionPoints,
	divisionPoints,
	median,
	starterLevels,
} from "./league-points.ts";
import {
	type CareerHistory,
	type LeagueBuild,
	ratedTeams,
	seededContent,
} from "./player-team-content.ts";
import { secondDivisions } from "./scope.ts";
import { seasonOf } from "./season.ts";

// Plan 53, §4.2: the second divisions get the attributes of the top leagues
// (same recipes, percentiles inside their own league and their own league
// points) and are seeded after every top team (D8). They are not played yet,
// so a team keeps its real roster even with an empty role.

/** What the second divisions must not take from the top content. */
export interface TopContent {
	teams: readonly { id: string; seed: number; league?: string }[];
	players: readonly {
		id?: string;
		handle: string;
		team?: string;
		role?: string;
		level?: number;
	}[];
}

/** The season of the top leagues, which every league must share. */
export function commonSeason(
	top: readonly RealSnapshot[],
	second: readonly RealSnapshot[],
) {
	const season = seasonOf(top);
	for (const snapshot of [...top, ...second]) {
		const own = seasonOf([snapshot]);
		if (own !== season)
			throw new Error(
				`${snapshot.league.id} has season ${own}, the content ${season}: run pnpm data:snapshot`,
			);
	}
	return season;
}

const options = (
	season: number,
	careers: CareerHistory,
	points: ReadonlyMap<string, number>,
): LeagueBuild => ({
	careers,
	season,
	exceptions: leagueMemberExceptions,
	lanePressure: [],
	fullRosters: false,
	points,
});

/** Median level of the starters of a top league in the top content. */
function topMedian(content: TopContent, league: string | undefined) {
	const leagueOf = new Map(content.teams.map((t) => [t.id, t.league]));
	return median(
		starterLevels(
			content.players.flatMap(({ team = "", role = "", level }) =>
				level !== undefined && leagueOf.get(team) === league
					? [{ team, role, level }]
					: [],
			),
		),
	);
}

/** The league points of each second division, from its data (plan 53 §4.2). */
export function secondDivisionPoints(
	top: readonly RealSnapshot[],
	second: readonly RealSnapshot[],
	topContent: TopContent,
): DivisionPoints[] {
	const season = commonSeason(top, second);
	if (season === undefined) return [];
	const starters = (division: RealSnapshot, points: number) =>
		starterLevels(
			ratedTeams(
				[division],
				options(season, new Map(), new Map([[division.league.id, points]])),
			).flatMap(({ players }) => players),
		);
	// A division with nobody to rate gets no points (and has no players).
	return second.flatMap((division) => {
		if (!starters(division, 0).length) return [];
		const id = division.league.id;
		const topId = secondDivisions.find((row) => row.id === id)?.top;
		const league = top.find((snapshot) => snapshot.league.id === topId);
		if (!league) throw new Error(`${id}: its top league is missing`);
		const pairs = bridgePairs(league, division);
		const topLevel = levelIn(league);
		const topLevels = pairs.map(({ player, role }) => topLevel(player, role));
		return divisionPoints(id, {
			bridgePlayers: pairs.length,
			gapAt: (points) => {
				const level = levelIn(division, points);
				return median(
					pairs.map(
						({ player, role }, i) => level(player, role) - (topLevels[i] ?? 0),
					),
				);
			},
			starterMedianAt: (points) => median(starters(division, points)),
			topMedian: topMedian(topContent, topId),
		});
	});
}

export function buildSecondDivisionContent(
	snapshots: readonly RealSnapshot[],
	top: TopContent,
	points: ReadonlyMap<string, number>,
	careers: CareerHistory = new Map(),
) {
	const season = seasonOf(snapshots);
	const built =
		season === undefined
			? []
			: ratedTeams(
					snapshots,
					options(season, careers, points),
					new Set([
						...top.teams.map(({ id }) => id),
						...top.players.flatMap(({ id }) => id ?? []),
					]),
				);
	return seededContent(built, {
		firstSeed: Math.max(0, ...top.teams.map(({ seed }) => seed)) + 1,
		reservedHandles: new Set(
			top.players.map(({ handle }) => handle.toLowerCase()),
		),
	});
}
