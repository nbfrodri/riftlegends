import type { Role } from "@rift-legends/contracts";
import { SCALE } from "../math";
import { roundHalfEven } from "../math/int";

/**
 * The first simulation whose every saved snapshot has the CS of the game.
 * #1174 came without a new version, so some games of 38 still have the
 * cosmetic one; counting again those that do not gives the same CS.
 */
export const CS_SAVED_SINCE = 39;

/** The first simulation whose junglers farm apart (#2247). */
export const JUNGLE_SINCE = 90;

type PerMinute = Readonly<Record<Role, number>>;

/**
 * CS of a minute each role farms, in hundredths (plan 08, #1174, #1869): the
 * pros' per minute of game (Leaguepedia, 4,756 lines per role of six leagues,
 * `CS × 60 / lengthSeconds`: 8.53, 7.04, 9, 9.95 and 1.09) over the share of
 * it they are up. In the 1,721 timelines of 2026 they are down 5.89, 5.69,
 * 5.31, 4.57 and 4.18 % of the game, and here nobody farms while down. The
 * jungle's is of its camps alone (#2247): 7.04 less 3 CS for each of the 0.107
 * epic monsters a minute and 1 for each of the 0.045 grubs, over the time up
 * less 7 s for each of the 0.0935 deaths a minute.
 */
const CS_PER_MINUTE: PerMinute = {
	top: 906,
	jungle: 716,
	mid: 950,
	bot: 1043,
	support: 114,
};
/** The first simulation that counts with it. */
const UP_SINCE = 77;
/** The jungle's of the ones between, with its epic monsters in it. */
const CAMPS_AND_EPICS = 746;
/** What the older ones counted with: the pros' per minute of game. */
const OLDER_CS_PER_MINUTE: PerMinute = {
	top: 853,
	jungle: 704,
	mid: 900,
	bot: 995,
	support: 109,
};

/**
 * CS of a player from the gold he farmed (#1174). The simulation counts gold,
 * not units: a minute of the farm his role earns (`farmPerMinute`) is worth a
 * minute of the role's pro CS while up. So the gold of one CS is the role's
 * farm of a minute over that CS; dying or winning lane trades moves it.
 * Rounded half to even; zero without farm. A jungler clears his camps at his
 * `pace`, per 10,000 of the role's. A game of an older simulation (`sim`) keeps
 * the CS it was played with.
 */
export function creepScore(
	role: Role,
	farmGold: number,
	farmPerMinute: number,
	{ sim, pace = SCALE }: { sim?: number | undefined; pace?: number } = {},
): number {
	if (farmGold <= 0 || farmPerMinute <= 0) return 0;
	return roundHalfEven(
		farmGold * perMinute(role, sim) * pace,
		farmPerMinute * 100 * SCALE,
	);
}

function perMinute(role: Role, sim = JUNGLE_SINCE): number {
	if (sim < UP_SINCE) return OLDER_CS_PER_MINUTE[role];
	return sim < JUNGLE_SINCE && role === "jungle"
		? CAMPS_AND_EPICS
		: CS_PER_MINUTE[role];
}
