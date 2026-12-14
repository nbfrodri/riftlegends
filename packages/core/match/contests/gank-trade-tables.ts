import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import ganks from "../../content/real/pro-ganks.json";
import { weighted } from "../../rng/helpers";
import type { Rng } from "../../rng/streams";
import { meleeWeighted } from "../attribution/champion-weights";
import { type MatchState, other } from "../state";
import type { ContestEvent } from "./contest";

// Who and where in a gank's trade (#1535), from the pros' gank moments
// (`pro-ganks.json`, `gankTrades`).

type Zone = ContestEvent["zone"];
export type Half = "top" | "bot";

const { score, victims, gankers, zones } = ganks.gankTrades;

/** Where a death falls, from the victim's side: lane, pit (river too) or either jungle. */
export const PLACES = (() => {
	const [lane = 0, river = 0, pit = 0, own = 0, enemy = 0] = zones;
	return [lane, river + pit, own, enemy];
})();

/** Each cell of the pros' score: the ganked side's deaths and the gankers'. */
export const CELLS = score.flatMap((row, index) =>
	row.map((count, traded) => ({ lost: index + 1, traded, count })),
);

/** The gank lanes, in the order of the pros' tables of roles. */
const GANK_LANES: readonly string[] = ["lane-top", "lane-mid", "lane-bot"];

/** Each laner's lane; the jungler has none. */
export const HOME: Partial<Record<Role, Zone>> = {
	top: "lane-top",
	mid: "lane-mid",
	bot: "lane-bot",
	support: "lane-bot",
};

/** Whether `role` is away from its lane in `zone`, as a roamer (K70). */
export function away(role: Role, zone: string) {
	if (role === "mid") return zone === "lane-top" || zone === "lane-bot";
	return role === "support" && (zone === "lane-top" || zone === "lane-mid");
}

/**
 * Whether `role` can kill or assist a trade's death in `zone`, tied to
 * `lane`: in a lane, its own laners and the junglers (user, 14-12); off the
 * lanes, anyone but a mid or support away from `lane`, who would be roaming.
 */
export function joins(role: Role, zone: Zone, lane: Zone) {
	if (zone.startsWith("lane-")) return role === "jungle" || HOME[role] === zone;
	return !away(role, lane);
}

/** The half of the map of `lane`: top's and bot's own; mid's, `mid`. */
export const halfOf = (lane: Zone, mid: Half): Half =>
	lane === "lane-top" ? "top" : lane === "lane-bot" ? "bot" : mid;

/** The zone of a death of `side` at place `place` of `PLACES`, on `half`. */
export function zoneAt(place: number, lane: Zone, side: Side, half: Half) {
	if (place === 0) return lane;
	if (place === 1) return half === "top" ? "baron-pit" : "dragon-pit";
	return `jungle-${place === 2 ? side : other(side)}-${half}` as const;
}

/**
 * Who of `side` dies, among the `up`, by the pros' roles in the moments of a
 * gank in `lane` on a `first` victim (user, 14-12). With no such death in
 * the pros among the `up`, by the gank lane's whatever its first victim;
 * none if those have none either. A melee support weighs more (#1548).
 */
export function victimOf(
	state: MatchState,
	rng: Rng,
	side: Side,
	winner: Side,
	gank: { readonly lane: Zone; readonly first: Role },
	up: readonly Role[],
) {
	const byFirst =
		(side === winner ? gankers : victims)[GANK_LANES.indexOf(gank.lane)] ?? [];
	const lane = ROLES.map((_, i) =>
		byFirst.reduce((sum, row) => sum + (row[i] ?? 0), 0),
	);
	const own = byFirst[ROLES.indexOf(gank.first)] ?? [];
	for (const table of [own, lane]) {
		const weights = meleeWeighted(
			state,
			side,
			up,
			up.map((role) => table[ROLES.indexOf(role)] ?? 0),
		);
		if (weights.some((weight) => weight > 0)) return up[weighted(rng, weights)];
	}
	return undefined;
}
