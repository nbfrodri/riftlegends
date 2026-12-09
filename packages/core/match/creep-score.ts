import type { Role } from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";

/**
 * Pro CS per minute of each role, in hundredths (plan 08, #1174): Leaguepedia,
 * 4,756 lines per role of six leagues, `CS × 60 / lengthSeconds`.
 */
const PRO_CS_PER_MINUTE: Record<Role, number> = {
	top: 853,
	jungle: 704,
	mid: 900,
	bot: 995,
	support: 109,
};

/**
 * CS of a player from the gold he farmed (#1174). The simulation counts gold,
 * not units: a minute of the farm his role earns (`farmPerMinute`) is worth a
 * minute of the role's pro CS. So the gold of one CS is the role's farm of a
 * minute over its pro CS per minute; dying or winning lane trades moves it.
 * Rounded half to even; zero without farm.
 */
export function creepScore(
	role: Role,
	farmGold: number,
	farmPerMinute: number,
): number {
	if (farmGold <= 0 || farmPerMinute <= 0) return 0;
	return roundHalfEven(farmGold * PRO_CS_PER_MINUTE[role], farmPerMinute * 100);
}
