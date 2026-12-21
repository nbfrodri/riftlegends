import {
	respawnTime,
	coreRules as rules,
} from "../../packages/core/pipeline.ts";
import type { GameDigest, Team } from "./timelines.ts";

/** Roles in Riot's participant order: 1–5 are blue, 6–10 red. */
export const roles = ["top", "jungle", "mid", "bot", "support"] as const;

export const teamOf = (pid: number): Team => (pid <= 5 ? 100 : 200);

/** The role of participant `pid` (1–10). */
export function roleOf(pid: number) {
	const role = roles[(pid - 1) % 5];
	if (!role) throw new Error(`Invalid participant ${pid}`);
	return role;
}

/** Basis points of `part` in `whole`; 0 for an empty whole. */
export const bp = (part: number, whole: number) =>
	whole ? Math.round((part * 10_000) / whole) : 0;

/** Nearest-rank percentile of a sorted list; 0 when it is empty. */
export function percentile(sorted: number[], percent: number) {
	if (!sorted.length) return 0;
	return sorted[
		Math.max(0, Math.ceil((percent * sorted.length) / 100) - 1)
	] as number;
}

/** Games and P10, P50 and P90 of `values` (any order). */
export function spread(values: number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	return {
		games: sorted.length,
		p10: percentile(sorted, 10),
		p50: percentile(sorted, 50),
		p90: percentile(sorted, 90),
	};
}

/** Deaths separated by at most this many seconds form one fight (K20). */
export const fightGap = 15;

/** Seconds after a fight's last death in which the winner converts it (K20). */
export const conversionWindow = 60;

/** A game's deaths grouped into fights, in order; each fight in order too. */
export function fightsOf(deaths: GameDigest["deaths"]) {
	const result: GameDigest["deaths"][] = [];
	for (const death of deaths) {
		const current = result.at(-1);
		const last = current?.at(-1);
		if (current && last && death[0] - last[0] <= fightGap) current.push(death);
		else result.push([death]);
	}
	return result;
}

/** The team that lost fewer players in a fight, if one did. */
export function fightWinner(deaths: GameDigest["deaths"]): Team | null {
	const blue = deaths.filter(([, pid]) => teamOf(pid) === 100).length;
	const red = deaths.length - blue;
	if (blue === red) return null;
	return blue < red ? 100 : 200;
}

/** Level of participant `pid` at `second`. */
export const levelAt = (digest: GameDigest, pid: number, second: number) =>
	1 + (digest.levels[pid - 1] ?? []).filter((at) => at <= second).length;

/** Seconds a player stays dead at `level` when dying at game second `second`: the simulation's own death timer (#654). */
export function deathSeconds(level: number, second: number) {
	return respawnTime(rules.deathTimer, level, second) - second;
}

/** `[death, respawn)` of every death. */
export function absences(digest: GameDigest) {
	return digest.deaths.map(([second, pid]) => ({
		pid,
		from: second,
		to: second + deathSeconds(levelAt(digest, pid, second), second),
	}));
}
