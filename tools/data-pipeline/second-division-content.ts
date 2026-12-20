import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { leagueMemberExceptions } from "./league-members.ts";
import {
	type CareerHistory,
	ratedTeams,
	seededContent,
} from "./player-team-content.ts";
import { seasonOf } from "./season.ts";

// Plan 53, §4.2: the second divisions get the attributes of the top leagues
// (same recipes, percentiles inside their own league and their own league
// points) and are seeded after every top team (D8). They are not played yet,
// so a team keeps its real roster even with an empty role.

/** What the second divisions must not take from the top content. */
export interface TopContent {
	teams: readonly { id: string; seed: number }[];
	players: readonly { id?: string; handle: string }[];
}

export function buildSecondDivisionContent(
	snapshots: readonly RealSnapshot[],
	top: TopContent,
	careers: CareerHistory = new Map(),
) {
	const season = seasonOf(snapshots);
	const built =
		season === undefined
			? []
			: ratedTeams(
					snapshots,
					{
						careers,
						season,
						exceptions: leagueMemberExceptions,
						lanePressure: [],
						fullRosters: false,
					},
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
