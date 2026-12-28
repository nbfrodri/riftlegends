import { ROLES, type Role } from "@rift-legends/contracts";
import timelines from "../../content/real/timelines.json";
import { at, near } from "./band-math";
import type { BandRow } from "./bands";

// K61 of plan 42 §10 (#1301): how far ahead of his rival a player is at 15:00,
// by role, against the pros' of 2026.

/** The gold of each blue player at 15:00 less his rival's, by role. */
export type GoldAhead = Readonly<Record<Role, number>>;

/** The gold ahead at 15:00 from the lines of `match.ended`; null for a game that ends before (G1). */
export function goldAhead(
	lines: readonly Readonly<Record<string, number>>[],
): GoldAhead | null {
	if (lines[0]?.gold15 === undefined) return null;
	const gold = lines.map(({ gold15 = 0 }) => gold15);
	return Object.fromEntries(
		ROLES.map((role, i) => [
			role,
			(gold[i] ?? 0) - (gold[i + ROLES.length] ?? 0),
		]),
	) as Record<Role, number>;
}

/** The five leagues with timelines are this far apart from each other. */
const WITHIN = 0.2;

/**
 * K61: the P90 of each role, within 20 % of the pros'. Only of the real pool.
 * One's lead is the rival's deficit, so each game counts both ways.
 */
export function goldAt15Rows(
	pool: string,
	games: readonly { readonly goldAhead: GoldAhead | null }[],
): BandRow[] {
	if (pool !== "real") return [];
	return ROLES.map((role) => {
		const leads = games.flatMap(({ goldAhead: ahead }) =>
			ahead ? [ahead[role], -ahead[role]] : [],
		);
		const pro = timelines.roles[role].gd15.p90;
		return near(
			`K61 ${role} gold ahead at 15:00, P90 (pro ${pro})`,
			at(leads, 0.9),
			pro,
			"pro within 20 %",
			pro * WITHIN,
			0,
		);
	});
}
