import {
	type MapSnapshot,
	type MatchEvent,
	ROLES,
	type Side,
} from "@rift-legends/contracts";
import { creepScore } from "./creep-score";
import { levelIn } from "./experience";
import { itemsIn } from "./items";
import { pitTimers } from "./pits";
import { type MatchState, minuteOf, soulOf } from "./state";
import { trackPlayerStats } from "./stats";

/**
 * One side of the map at second `end` of the game: as the minute ends, or as
 * the nexus falls in the last snapshot. Nothing rebuilds after it (#1073).
 */
const side = (
	state: MatchState,
	which: Side,
	end: number,
): MapSnapshot["blue"] => {
	const s = state[which];
	const soulType = soulOf(s);
	/** The minute a buff ends, or null once it has ended. */
	const until = (minute: number) => (minute > state.minute ? minute : null);
	// Structures are back at a second of the game (#904).
	const back = (second: number) => (second > end ? second : null);
	const nexusRespawns = s.nexusTowers
		.filter((second) => second > end)
		.sort((a, b) => a - b);
	return {
		gold: s.gold,
		kills: s.kills,
		towers: { ...s.towers },
		nexusTowers: nexusRespawns.length,
		nexusRespawns,
		inhibitors: {
			top: back(s.inhibitors.top),
			mid: back(s.inhibitors.mid),
			bot: back(s.inhibitors.bot),
		},
		dragons: s.drakes.length,
		drakes: [...s.drakes],
		soul: soulType !== undefined,
		...(soulType && { soulType }),
		grubs: s.grubs,
		heralds: s.heralds,
		barons: s.barons,
		elders: s.elders,
		buffs: {
			herald: until(s.buffs.herald),
			baron: until(s.buffs.baron),
			elder: until(s.buffs.elder),
		},
	};
};

/**
 * Captures plain JSON snapshots while processing only the new minute's events.
 * Each player's CS comes from the gold he farmed (#1174).
 */
export function trackSnapshots(initial: MatchState) {
	const stats = trackPlayerStats(initial.context, initial.context.rules);

	return (
		state: MatchState,
		events: readonly MatchEvent[],
		elapsed: number,
	): MapSnapshot => {
		for (const event of events) stats.record(event);
		return {
			minute: state.minute,
			blue: side(state, "blue", elapsed),
			red: side(state, "red", elapsed),
			pits: pitTimers(state),
			players: stats.at(
				minuteOf(elapsed),
				(
					{ player, role, side },
					{ kills, deaths, assists },
					gold,
					_damage,
					farmGold,
				) => {
					const perMinute = stats.farmPerMinute[ROLES.indexOf(role)] ?? 0;
					const cs = creepScore(role, farmGold, perMinute);
					const { respawnAt, ultReadyAt, spells } = state[side].players[role];
					return {
						player,
						kills,
						deaths,
						assists,
						gold,
						cs,
						respawnAt,
						ultReadyAt,
						spells: [{ ...spells[0] }, { ...spells[1] }] as const,
						level: levelIn(state, side, role),
						items: [...itemsIn(state, side, role)],
					};
				},
				elapsed,
			),
		};
	};
}
