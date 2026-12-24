import {
	type MapSnapshot,
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import { creepScore } from "./creep-score";
import { minuteOf } from "./state";
import { trackPlayerStats } from "./stats";

const NO_KINDS = Object.fromEntries(
	ROLES.map((role) => [role, null]),
) as Record<Role, null>;

/** A neutral form of the day: the CS does not read it, only the damage (#1132). */
const NO_FORM = {
	team: 0,
	players: Object.fromEntries(ROLES.map((role) => [role, 0])) as Record<
		Role,
		number
	>,
};

/**
 * The CS of every snapshot of a stored game, counted again from its facts as
 * the game counts it (#1174). A career saved before it kept a cosmetic CS in
 * the user's series; the farm gold does not depend on the content, so any
 * version reads the same. The CS of a minute of farm is the one of `sim`, the
 * simulation the game was played with (#1869).
 * Snapshot players go blue top to support, then red.
 */
export function recountCs(
	facts: readonly Emitted[],
	snapshots: readonly MapSnapshot[],
	rules: MatchContent["rules"],
	sim: number,
): MapSnapshot[] {
	const first = snapshots[0];
	if (!first) return [];
	const playersOf = (offset: number) =>
		Object.fromEntries(
			ROLES.map((role, i) => [role, first.players[offset + i]?.player ?? ""]),
		) as Record<Role, string>;
	const teams: Record<
		Side,
		{
			players: Record<Role, string>;
			kinds: typeof NO_KINDS;
			form: typeof NO_FORM;
		}
	> = {
		blue: { players: playersOf(0), kinds: NO_KINDS, form: NO_FORM },
		red: { players: playersOf(ROLES.length), kinds: NO_KINDS, form: NO_FORM },
	};
	const stats = trackPlayerStats(teams, rules);
	const events = facts.flatMap(({ type, ...event }) =>
		type === "match.event" ? [event as unknown as MatchEvent] : [],
	);
	const ended = facts.find(({ type }) => type === "match.ended");
	const duration = typeof ended?.duration === "number" ? ended.duration : 0;
	let next = 0;
	return snapshots.map((snapshot, index) => {
		const last = index === snapshots.length - 1 && duration > 0;
		const elapsed = last ? duration : snapshot.minute * 60;
		for (; (events[next]?.minute ?? Infinity) <= snapshot.minute; next++)
			stats.record(events[next] as MatchEvent);
		const cs = new Map(
			stats.at(
				minuteOf(elapsed),
				({ player, role }, _line, _gold, _damage, farmGold) =>
					[
						player,
						creepScore(
							role,
							farmGold,
							stats.farmPerMinute[ROLES.indexOf(role)] ?? 0,
							sim,
						),
					] as const,
				elapsed,
			),
		);
		return {
			...snapshot,
			players: snapshot.players.map((p) => ({
				...p,
				cs: cs.get(p.player) ?? p.cs,
			})),
		};
	});
}
