import {
	type MatchContent,
	type MatchEvent,
	ROLES,
	type Side,
} from "@rift-legends/contracts";
import { creepScore, JUNGLE_SINCE } from "./creep-score";
import { trackDown } from "./dead-passive";
import { farmed, laneFarmByRole, type Slot } from "./economy";
import { epicCs, jungleFarm } from "./jungle-farm";

/** What a solo kill in top or mid paid on top before version 91 (#2186). */
const OLD_SOLO_GOLD = 50;
const NO_SOLO_GOLD_SINCE = 91;

const JUNGLE = ROLES.indexOf("jungle");
const SIDES: readonly Side[] = ["blue", "red"];

/**
 * The CS of each player, from the events of a game: the minutes of his role's
 * farm he is up for and the lane trades he wins (#1174), a jungler's at his own
 * pace, and the epic monsters (#2247). It counts as simulation `sim` does;
 * today's without it.
 */
export function trackCs(
	farming: Readonly<Record<Side, number>>,
	{ economy }: MatchContent["rules"],
	slots: ReadonlyMap<string, Slot>,
	sim?: number,
) {
	const apart = sim === undefined || sim >= JUNGLE_SINCE;
	const soloGold =
		sim !== undefined && sim < NO_SOLO_GOLD_SINCE ? OLD_SOLO_GOLD : 0;
	const role = farmed(economy.passive);
	const { pace } = jungleFarm(economy.passive, farming);
	const down = trackDown(slots, { blue: role, red: role }, apart);
	/** Farm beyond the passive income, in gold: the lane trades. */
	const extra = { blue: ROLES.map(() => 0), red: ROLES.map(() => 0) };
	const epics = { blue: ROLES.map(() => 0), red: ROLES.map(() => 0) };
	const add = (to: number[], i: number, amount: number) => {
		to[i] = (to[i] as number) + amount;
	};
	return {
		record(event: MatchEvent) {
			down.add(event);
			const lane = laneFarmByRole(event, economy, soloGold);
			for (const side of SIDES)
				lane[side].forEach((gold, i) => {
					add(extra[side], i, gold);
				});
			if (!apart) return;
			for (const { side, role, cs } of epicCs(event))
				add(epics[side], ROLES.indexOf(role), cs);
		},
		/** The CS of `side` by role as second `seconds` ends, in minute `minutes`. */
		at(side: Side, minutes: number, seconds: number): number[] {
			const lost = down.through(minutes)[side];
			// The economy pays the whole last minute; the farm counts what was played.
			const unplayed = down.upIn(seconds, minutes * 60)[side];
			return ROLES.map((name, i) => {
				const perMinute = role[i] as number;
				const farm =
					perMinute * minutes -
					(lost[i] as number) -
					(unplayed[i] as number) +
					(extra[side][i] as number);
				return (
					(epics[side][i] as number) +
					creepScore(name, farm, perMinute, {
						sim,
						...(apart && i === JUNGLE && { pace: pace[side] }),
					})
				);
			});
		},
	};
}
