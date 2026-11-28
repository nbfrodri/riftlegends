import { ROLES, type Role } from "@rift-legends/contracts";
import { SCALE } from "../math";
import { comfort } from "./components/comfort";
import { meta } from "./components/meta";
import type { indexContent } from "./content-index";

/** What a champion is worth in one lane for a team, whatever the picks are. */
export interface Lane {
	readonly role: Role;
	readonly meta: number;
	readonly comfort: number;
	/** Matchups of the champion in this lane, by opponent. */
	readonly row: ReadonlyMap<string, number> | undefined;
}

type Index = ReturnType<typeof indexContent>;
const cache = new WeakMap<Index, Map<string, Map<string, readonly Lane[]>>>();

/** The lanes of `champion` for `team`, in the order of the content; read once per content. */
export function lanesOf(
	index: Index,
	team: string,
	champion: string,
): readonly Lane[] {
	let byTeam = cache.get(index);
	if (!byTeam) {
		byTeam = new Map();
		cache.set(index, byTeam);
	}
	let byChampion = byTeam.get(team);
	if (!byChampion) {
		byChampion = new Map();
		byTeam.set(team, byChampion);
	}
	let lanes = byChampion.get(champion);
	if (!lanes) {
		const roster = index.rosters.get(team);
		lanes =
			index.champions.get(champion)?.positions.map(({ role, tier }) => ({
				role,
				meta: meta(tier),
				comfort: comfort(roster?.get(role), champion),
				row: index.matchups.get(champion)?.get(role),
			})) ?? [];
		byChampion.set(champion, lanes);
	}
	return lanes;
}

/** The lanes of a champion a team can still fill, with what bounds their totals. */
export interface OpenLanes {
	/** The lanes of `lanesOf` whose role is open, in the same order. */
	readonly lanes: readonly Lane[];
	readonly roles: readonly Role[];
	/** Lanes where the team's player is comfortable on the champion. */
	readonly trusted: number;
	/** Best lane tier, 0 at least. */
	readonly metaTop: number;
	/** Best matchup of any lane, 0 at least. */
	readonly matchupTop: number;
	/** Best meta, comfort and matchup of one lane; 0 without lanes. */
	readonly laneTop: number;
}

/** A bit per role of `ROLES`: the roles a team can still fill. */
export function roleMask(open: (role: Role) => boolean) {
	let mask = 0;
	for (let i = 0; i < ROLES.length; i++)
		if (open(ROLES[i] as Role)) mask |= 1 << i;
	return mask;
}

const tops = new WeakMap<ReadonlyMap<string, number>, number>();
/** The best value of a matchup row in points, and 0 at least: no worst matchup is above it. */
export function topOf(row: ReadonlyMap<string, number>) {
	let top = tops.get(row);
	if (top === undefined) {
		top = 0;
		for (const value of row.values())
			if (value * SCALE > top) top = value * SCALE;
		tops.set(row, top);
	}
	return top;
}

function openLanes(lanes: readonly Lane[], mask: number): OpenLanes {
	const open = lanes.filter(
		(lane) => (mask & (1 << ROLES.indexOf(lane.role))) !== 0,
	);
	let laneTop = 0;
	let matchupTop = 0;
	let metaTop = 0;
	if (open.length) {
		laneTop = Number.NEGATIVE_INFINITY;
		for (const lane of open) {
			const top = lane.row ? topOf(lane.row) : 0;
			if (top > matchupTop) matchupTop = top;
			if (lane.meta > metaTop) metaTop = lane.meta;
			const total = lane.meta + lane.comfort + top;
			if (total > laneTop) laneTop = total;
		}
	}
	return {
		lanes: open,
		roles: open.map((lane) => lane.role),
		trusted: open.filter((lane) => lane.comfort > 0).length,
		metaTop,
		matchupTop,
		laneTop,
	};
}

const opened = new WeakMap<readonly Lane[], (OpenLanes | undefined)[]>();

/** `lanesOf` restricted to the roles in `mask` (see `roleMask`); read once per mask. */
export function openLanesOf(
	index: Index,
	team: string,
	champion: string,
	mask: number,
): OpenLanes {
	const lanes = lanesOf(index, team, champion);
	let byMask = opened.get(lanes);
	if (!byMask) {
		byMask = [];
		opened.set(lanes, byMask);
	}
	let open = byMask[mask];
	if (!open) {
		open = openLanes(lanes, mask);
		byMask[mask] = open;
	}
	return open;
}
