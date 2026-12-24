import type { Role } from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";

type PerMinute = Readonly<Record<Role, number>>;

/**
 * CS of a minute each role farms, in hundredths (plan 08, #1174, #1869): the
 * pros' per minute of game (Leaguepedia, 4,756 lines per role of six leagues,
 * `CS × 60 / lengthSeconds`: 8.53, 7.04, 9, 9.95 and 1.09) over the share of
 * it they are up. In the 1,721 timelines of 2026 they are down 5.89, 5.69,
 * 5.31, 4.57 and 4.18 % of the game, and here nobody farms while down.
 */
const CS_PER_MINUTE: PerMinute = {
	top: 906,
	jungle: 746,
	mid: 950,
	bot: 1043,
	support: 114,
};
/** The first simulation that counts with it. */
const UP_SINCE = 77;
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
 * Rounded half to even; zero without farm. A game of an older simulation
 * (`sim`) keeps the CS it was played with.
 */
export function creepScore(
	role: Role,
	farmGold: number,
	farmPerMinute: number,
	sim?: number,
): number {
	if (farmGold <= 0 || farmPerMinute <= 0) return 0;
	const perMinute =
		sim !== undefined && sim < UP_SINCE ? OLDER_CS_PER_MINUTE : CS_PER_MINUTE;
	return roundHalfEven(farmGold * perMinute[role], farmPerMinute * 100);
}
