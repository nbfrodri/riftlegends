import { pick, weighted } from "../../rng/helpers";
import type { Rng } from "../../rng/streams";
import { MID_GAME } from "../phase";

/** Where a fight can be played: the four jungle quadrants and the two pits. */
const ZONES = [
	"jungle-blue-top",
	"jungle-blue-bot",
	"jungle-red-top",
	"jungle-red-bot",
	"dragon-pit",
	"baron-pit",
] as const;
/**
 * Weight, per 10,000, of each of `ZONES` for a fight before 14:00 (plan 45,
 * E5, user 13-12): of the deaths of the pros' early fights off the lanes,
 * 30.2 % fall in a jungle quadrant (1,721 timelines of 2026); the rest, in
 * the river, the lanes and the pits, go to the pits, since the map has no
 * river. From 14:00 every zone is as likely as the others.
 */
const EARLY_ZONE_WEIGHTS = [755, 755, 755, 755, 3490, 3490] as const;

/** Where a fight at second `now` of the game is played: one draw of `rng`. */
export const fightZone = (rng: Rng, now: number): (typeof ZONES)[number] =>
	now < MID_GAME * 60
		? (ZONES[weighted(rng, EARLY_ZONE_WEIGHTS)] ?? "dragon-pit")
		: pick(rng, ZONES);
