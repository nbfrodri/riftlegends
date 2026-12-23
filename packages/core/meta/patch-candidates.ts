import { type AiContent, ROLES, type Role } from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { max, roundHalfEven } from "../math/int";
import { type PatchStats, presenceIn, presenceOf } from "./patch-stats";
import { type MetaState, tierCountsIn } from "./power";
import { hasRoom } from "./power-order";
import { tierSteps } from "./tier-steps";
import { SMALL_SAMPLE } from "./tiers";

// Who a patch can change and which way (plan 18, §4, step 2; M5 and M6).

/** Presence and win rate from which a champion dominates, × 10,000. */
const DOMINANT_PRESENCE = 4000;
const DOMINANT_WIN_RATE = 5600;
/** Even games added to a win rate: a few wins in a row are not dominance. */
const EVEN_GAMES = 40;
/** What a point of win rate over the bar weighs, in points of presence. */
const WIN_RATE_WEIGHT = 5;
/** Presence under which a champion is forgotten, × 10,000. */
const FORGOTTEN_PRESENCE = 100;

type Direction = 1 | -1;

export interface Candidate {
	readonly champion: string;
	readonly role: Role;
	readonly presence: number;
	readonly picks: number;
	readonly wins: number;
	/** How far over the bars it is: 0 unless it dominates the role. */
	readonly excess: number;
	/** The ways a patch can move it. */
	readonly directions: readonly Direction[];
}

export interface PatchCandidates {
	/** To nerf. */
	readonly dominant: readonly Candidate[];
	/** To buff. */
	readonly forgotten: readonly Candidate[];
	/** For the adjustments. */
	readonly others: readonly Candidate[];
}

/** How far over the bars of dominance; a small sample is never over them. */
function excessOf(row: ReturnType<typeof presenceIn>): number {
	const winRate = roundHalfEven(
		(2 * row.wins + EVEN_GAMES) * SCALE,
		2 * (row.picks + EVEN_GAMES),
	);
	const over = (value: number, bar: number, sample: number) =>
		sample < SMALL_SAMPLE ? 0 : max(0, value - bar + 1);
	return (
		over(row.presence, DOMINANT_PRESENCE, row.contested) +
		WIN_RATE_WEIGHT * over(winRate, DOMINANT_WIN_RATE, row.picks)
	);
}

/** The roles of the champions a patch can change, by why it would. */
export function patchCandidates(
	{ power }: MetaState,
	stats: PatchStats,
	champions: AiContent["champions"],
): PatchCandidates {
	const rows = ROLES.flatMap((role) => {
		const steps = tierSteps(power[role], tierCountsIn(champions, role));
		return champions
			.filter(({ positions }) => positions.some((p) => p.role === role))
			.map(({ id }): Candidate => {
				const row = presenceIn(stats, id, role);
				const directions: Direction[] = [];
				if (hasRoom(steps, id, 1)) directions.push(1);
				if (row.picks > 0 && hasRoom(steps, id, -1)) directions.push(-1);
				return {
					champion: id,
					role,
					presence: row.presence,
					picks: row.picks,
					wins: row.wins,
					excess: excessOf(row),
					directions,
				};
			});
	});
	const dominating = new Set(
		rows.filter(({ excess }) => excess > 0).map(({ champion }) => champion),
	);
	const unseen = (champion: string) =>
		stats.games > 0 && presenceOf(stats, champion) < FORGOTTEN_PRESENCE;
	const rest = rows.filter(
		({ champion, directions }) =>
			!dominating.has(champion) && directions.length > 0,
	);
	return {
		dominant: rows.filter(
			({ excess, directions }) => excess > 0 && directions.includes(-1),
		),
		forgotten: rest.filter(
			({ champion, directions }) => unseen(champion) && directions.includes(1),
		),
		others: rest.filter(({ champion }) => !unseen(champion)),
	};
}
