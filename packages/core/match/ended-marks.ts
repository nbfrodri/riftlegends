import {
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Side,
} from "@rift-legends/contracts";
import { creepScore } from "./creep-score";
import type { MatchState } from "./state";
import { trackPlayerStats } from "./stats";

// What `match.ended` keeps of the course of a game (plan 42, E4, #1332): the
// AI's series keep neither their events nor their maps. It only reads the
// game played: nothing here draws or decides.

/** The minutes whose end the pros compare the lanes at. */
const MARK_MINUTES = [10, 15] as const;

/** The states of a game as each mark ends, only of the marks it reached. */
export const markStates = (
	minutes: readonly { readonly state: MatchState }[],
): MatchState[] =>
	MARK_MINUTES.flatMap((minute) => {
		const state = minutes[minute - 1]?.state;
		return state && state.winner === null ? [state] : [];
	});

/**
 * The gold, CS and experience of each player at each mark, blue's five in role
 * order and then red's: `gold10`, `cs10`, `xp10` and the same at 15:00, as the
 * map of that minute has them.
 */
export function earlyMarks(
	events: readonly MatchEvent[],
	marked: readonly MatchState[],
	rules: MatchContent["rules"],
): Record<string, number>[] {
	const lines: Record<string, number>[] = [];
	const [first] = marked;
	if (!first) return lines;
	const stats = trackPlayerStats(first.context, rules);
	let next = 0;
	for (const state of marked) {
		const { minute } = state;
		for (; (events[next]?.minute ?? Infinity) <= minute; next++)
			stats.record(events[next] as MatchEvent);
		stats
			.at(minute, ({ side, role }, _line, gold, _damage, farmGold) => {
				const index = ROLES.indexOf(role);
				const farm = stats.farmPerMinute[index] ?? 0;
				return {
					[`gold${minute}`]: gold,
					[`cs${minute}`]: creepScore(role, farmGold, farm),
					[`xp${minute}`]: state[side].xp[index] ?? 0,
				};
			})
			.forEach((mark, i) => {
				lines[i] = { ...lines[i], ...mark };
			});
	}
	return lines;
}

/** Who took the first of each kind, and the dragons of each side (no elder). */
export function objectiveMarks(
	events: readonly MatchEvent[],
	{ blue, red }: MatchState,
) {
	const first = (kind: MatchEvent["kind"]): Side | null =>
		events.find((event) => event.kind === kind)?.side ?? null;
	return {
		firsts: {
			tower: first("tower"),
			dragon: first("dragon"),
			herald: first("herald"),
			baron: first("baron"),
		},
		dragons: { blue: blue.drakes.length, red: red.drakes.length },
	};
}
