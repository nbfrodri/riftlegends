import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import { edge } from "../contests/edge";
import { MATCH_CONTESTS, matchDuration, playEvents, playMinute } from "../loop";
import { gameSecond, isAlive } from "../player-state";
import { createMatch, type Lane, type MatchState } from "../state";
import { scenario } from "./scenarios";

const LANES: readonly Lane[] = ["top", "mid", "bot"];
/** The minutes a gank can happen, as the gank contest's. */
const GANK_MINUTES = [4, 6, 8, 10, 12, 14];

/** `state` with the Flash of `role` of `side` back only after `second`. */
const noFlash = (
	state: MatchState,
	side: Side,
	role: Role,
	second: number,
): MatchState => ({
	...state,
	[side]: {
		...state[side],
		players: {
			...state[side].players,
			[role]: {
				...state[side].players[role],
				spells: state[side].players[role].spells.map((spell) =>
					spell.id === "flash" ? { ...spell, readyAt: second + 1 } : spell,
				),
			},
		},
	},
});

/**
 * Paired probes at the start of every gank minute of real games (K28, plan
 * 08 #374): the chance the rival wins a gank on a lane whose laner has Flash
 * ready, against the same laner with it on cooldown, in percentage points.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function flashProbes(games: number) {
	const gains: number[] = [];
	for (let seed = 0; seed < games; seed++) {
		// Folds the minutes itself: a kill after the nexus can stay in the last states (#1991).
		let state = createMatch(scenario(0, seed, "real"));
		while (state.winner === null && state.minute < 14) {
			state = playMinute(state, MATCH_CONTESTS).state;
			const probe = { ...state, minute: state.minute + 1 };
			if (state.winner !== null || !GANK_MINUTES.includes(probe.minute))
				continue;
			const at = gameSecond(probe.minute, 0);
			for (const side of ["blue", "red"] as const) {
				for (const lane of LANES) {
					const flash = probe[side].players[lane].spells.find(
						({ id }) => id === "flash",
					);
					if (!flash || flash.readyAt > at || !isAlive(probe, side, lane, at))
						continue;
					const rival = (s: MatchState) => {
						const blue = edge(s, "jungle", {}, lane, at).blue;
						return side === "blue" ? 10_000 - blue : blue;
					};
					gains.push(
						(rival(noFlash(probe, side, lane, at)) - rival(probe)) / 100,
					);
				}
			}
		}
	}
	return gains;
}

/**
 * Flashes and ultimates each player uses per 30 minutes, by role, over real
 * games (K29, plan 08 #374).
 */
export function usesPer30(games: number) {
	const uses = Object.fromEntries(
		ROLES.map((role) => [role, { flash: [] as number[], ult: [] as number[] }]),
	) as Record<Role, { flash: number[]; ult: number[] }>;
	for (let seed = 0; seed < games; seed++) {
		const { events } = playEvents(scenario(0, seed, "real"), MATCH_CONTESTS);
		const halfHours = matchDuration(events.at(-1)) / 1800;
		for (const side of ["blue", "red"] as const) {
			for (const role of ROLES) {
				const spent = events.flatMap((e) =>
					(e.spent?.[side] ?? []).filter((s) => s.role === role),
				);
				const count = (resource: string) =>
					spent.filter((s) => s.resource === resource).length / halfHours;
				uses[role].flash.push(count("flash"));
				uses[role].ult.push(count("ult"));
			}
		}
	}
	return uses;
}
