import { type MatchEvent, ROLES, type Side } from "@rift-legends/contracts";
import { min } from "../math";
import type { MatchCause } from "./cause-keys";
import { killSecond } from "./player-state";
import type { Lane, MatchState } from "./state";

type Kill = MatchEvent["kills"][number];
const FIRST_BLOOD_KILLER = 100;
const FIRST_BLOOD_ASSIST = 50;
export const SOLO_GOLD = 50;
const SOLO_EXPERIENCE = 60;
const SOLO_LANES = new Set(["lane-top", "lane-mid"]);
const SPREE_TIERS = [3, 4, 5, 6, 7, 8] as const;
const BOUNTIES = [0, 0, 0, 150, 300, 400, 500, 600, 700] as const;

export const spreeBounty = (kills: number) => BOUNTIES[min(kills, 8)] ?? 0;

export interface MatchPlays {
	readonly streaks: ReadonlyMap<string, number>;
	readonly laneExperience: Readonly<Record<Lane, number>>;
}

export const startPlays = (): MatchPlays => ({
	streaks: new Map(),
	laneExperience: { top: 0, mid: 0, bot: 0 },
});

/**
 * Whether the five of `side` are down at `second` of the game: dead since an
 * earlier event, or among the `fallen` of this one, by when each comes back.
 */
const wipedOut = (
	state: MatchState,
	side: Side,
	second: number,
	fallen: ReadonlyMap<string, number>,
) =>
	ROLES.every((role) => {
		const own = state[side].players[role];
		const back = fallen.get(state.context[side].players[role]);
		if (back !== undefined) return back > second;
		return own.diedAt <= second && own.respawnAt > second;
	});

/** Adds kill-derived facts and their gold in contest order. */
export function recordPlays(current: MatchState, resolved: MatchEvent[]) {
	if (resolved.every(({ kills }) => kills.length === 0))
		return { plays: current.plays, events: resolved };

	const streaks = new Map(current.plays.streaks);
	const laneExperience = { ...current.plays.laneExperience };
	const { slots } = current.context;
	let withoutKills = current.blue.kills + current.red.kills === 0;
	const events = resolved.map((event) => {
		if (event.kills.length === 0) return event;
		const gold = { ...event.gold };
		const fallen = new Map<string, number>();
		let ace = false;
		const kills = [...event.kills]
			.sort((a, b) => (a.fightSecond ?? 0) - (b.fightSecond ?? 0))
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
			.map((kill): Kill => {
				const side = slots.get(kill.killer)?.side;
				const victimSide = slots.get(kill.victim)?.side;
				if (!side || !victimSide || side === victimSide) return kill;
				const recorded = { ...kill };
				const shutdown = spreeBounty(streaks.get(kill.victim) ?? 0);
				streaks.delete(kill.victim);
				const count = (streaks.get(kill.killer) ?? 0) + 1;
				streaks.set(kill.killer, count);
				const spree = SPREE_TIERS[count - 3];
				if (spree) recorded.spree = spree;
				if (shutdown > 0) {
					gold[side] += shutdown;
					recorded.shutdown = shutdown;
				}
				if (withoutKills) {
					const assistGold = kill.assists.length > 0 ? FIRST_BLOOD_ASSIST : 0;
					recorded.firstBlood = { killerGold: FIRST_BLOOD_KILLER, assistGold };
					gold[side] += FIRST_BLOOD_KILLER + assistGold;
					withoutKills = false;
				}
				if (
					event.kind === "lane" &&
					SOLO_LANES.has(event.zone) &&
					kill.assists.length === 0
				) {
					const lane = event.zone === "lane-top" ? "top" : "mid";
					recorded.soloKill = true;
					gold[side] += SOLO_GOLD;
					laneExperience[lane] +=
						side === "blue" ? SOLO_EXPERIENCE : -SOLO_EXPERIENCE;
				}
				fallen.set(kill.victim, kill.respawnAt ?? 0);
				if (wipedOut(current, victimSide, killSecond(event, kill), fallen)) {
					recorded.ace = true;
					ace = true;
				}
				return recorded;
			});
		const causes = ace
			? [...event.causes, { key: "ace", points: 0 } satisfies MatchCause]
			: event.causes;
		return { ...event, kills, gold, causes };
	});
	return { plays: { streaks, laneExperience }, events };
}
