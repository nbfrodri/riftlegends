import { ROLES } from "@rift-legends/contracts";
import { CHAMPION_KINDS } from "../champion-kind";
import { PRO_TAKEN } from "../damage-taken";
import { at, fs } from "./band-math";
import type { BandRow, Game } from "./bands";

// K60 (plan 42, #1332): the share of its team's damage each role takes, from
// P10 to P90, falls inside the pros'.

/** The pools with real champions: only there a kind has pro lines to meet. */
const REAL_CHAMPIONS = ["real", "real-champions"];
/** Sampled lines a kind needs to be judged, as K6 and K7 by kind. */
const MIN_LINES = 100;

function row(
	label: string,
	shares: readonly number[],
	[, p10, p90]: readonly [number, number, number],
): BandRow {
	const [low, high] = [at(shares, 0.1), at(shares, 0.9)];
	const [min, max] = [p10 / 100, p90 / 100];
	return {
		band: `K60 ${label} damage taken share (P10, P90), %`,
		measured: fs([low, high]),
		limit: `${min} to ${max}`,
		holds: low >= min && high <= max,
	};
}

/**
 * K60 by role and, with real champions, by kind. Every champion of the control
 * pool is a carry, so its top is judged against the carry tops, as in K6.
 */
export function takenRows(pool: string, games: readonly Game[]): BandRow[] {
	const teams = games.flatMap((g) => g.teams);
	const real = REAL_CHAMPIONS.includes(pool);
	return ROLES.flatMap((role) => {
		const { all, kinds } = PRO_TAKEN[role];
		const carryTop = pool === "control" && role === "top";
		const whole = row(
			role,
			teams.map((t) => t.line[role].takenShare),
			(carryTop && kinds.carry) || all,
		);
		if (!real) return [whole];
		return [
			whole,
			...CHAMPION_KINDS.flatMap((kind) => {
				const pro = kinds[kind];
				const own = teams.flatMap((t) =>
					t.kinds[role] === kind ? [t.line[role].takenShare] : [],
				);
				return pro && own.length >= MIN_LINES
					? [row(`${role} ${kind}`, own, pro)]
					: [];
			}),
		];
	});
}
