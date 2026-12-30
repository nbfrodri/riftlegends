import { type MatchEvent, ROLES, type Role } from "@rift-legends/contracts";
import { max } from "../math";
import { afterKill, type Discounts, priceGold, withDiscount } from "./bounty";
import { levelIn } from "./experience";
import { spreeBounty } from "./spree";
import type { Lane, MatchState } from "./state";

type Kill = MatchEvent["kills"][number];
const FIRST_BLOOD_KILLER = 100;
const FIRST_BLOOD_ASSIST = 50;
export const SOLO_GOLD = 50;
const SOLO_EXPERIENCE = 60;
const SOLO_LANES = new Set(["lane-top", "lane-mid"]);
const SPREE_TIERS = [3, 4, 5, 6, 7, 8] as const;

export interface MatchPlays {
	/** Kills of the game of each player who has any (#540). */
	readonly kills: ReadonlyMap<string, number>;
	readonly streaks: ReadonlyMap<string, number>;
	readonly laneExperience: Readonly<Record<Lane, number>>;
	/** What the deaths of each player take off his price (#2186). */
	readonly discounts: Discounts;
}

export const startPlays = (): MatchPlays => ({
	kills: new Map(),
	streaks: new Map(),
	laneExperience: { top: 0, mid: 0, bot: 0 },
	discounts: new Map(),
});

/**
 * `state` with one more kill for each of `killers`: the next killer of the same
 * contest is drawn by them too (#1927). `recordPlays` counts them for good, from
 * the state before the contest.
 */
export function withKills(
	state: MatchState,
	killers: readonly string[],
): MatchState {
	const kills = new Map(state.plays.kills);
	for (const killer of killers) kills.set(killer, (kills.get(killer) ?? 0) + 1);
	return { ...state, plays: { ...state.plays, kills } };
}

/** `kill` with what its victim's level, as the event comes, adds to its gold (#1301). */
function withLevelGold(state: MatchState, kill: Kill): Kill {
	const { slots, rules } = state.context;
	const slot = slots.get(kill.victim);
	if (!slot) return kill;
	const { after, gold } = rules.economy.killLevel;
	const level = levelIn(state, slot.side, ROLES[slot.index] as Role);
	const levelGold = gold * max(0, level - after);
	return levelGold > 0 ? { ...kill, levelGold } : kill;
}

/** Adds kill-derived facts and their gold in contest order. */
export function recordPlays(current: MatchState, resolved: MatchEvent[]) {
	if (resolved.every(({ kills }) => kills.length === 0))
		return { plays: current.plays, events: resolved };

	const taken = new Map(current.plays.kills);
	const streaks = new Map(current.plays.streaks);
	const laneExperience = { ...current.plays.laneExperience };
	let { discounts } = current.plays;
	const { slots, rules } = current.context;
	let withoutKills = current.blue.kills + current.red.kills === 0;
	const events = resolved.map((event) => {
		if (event.kills.length === 0) return event;
		const gold = { ...event.gold };
		const kills = [...event.kills]
			.sort((a, b) => (a.fightSecond ?? 0) - (b.fightSecond ?? 0))
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
			.map((kill): Kill => {
				const side = slots.get(kill.killer)?.side;
				const victimSide = slots.get(kill.victim)?.side;
				if (!side || !victimSide || side === victimSide) return kill;
				const shutdown = spreeBounty(streaks.get(kill.victim) ?? 0);
				const levelled = withLevelGold(current, kill);
				const recorded = {
					...withDiscount(
						discounts,
						shutdown > 0 ? { ...levelled, shutdown } : levelled,
						rules.economy,
					),
				};
				gold[side] += priceGold(recorded) + shutdown;
				discounts = afterKill(discounts, recorded, rules.economy);
				streaks.delete(kill.victim);
				const count = (streaks.get(kill.killer) ?? 0) + 1;
				streaks.set(kill.killer, count);
				taken.set(kill.killer, (taken.get(kill.killer) ?? 0) + 1);
				const spree = SPREE_TIERS[count - 3];
				if (spree) recorded.spree = spree;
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
				return recorded;
			});
		return { ...event, kills, gold };
	});
	return {
		plays: { kills: taken, streaks, laneExperience, discounts },
		events,
	};
}
