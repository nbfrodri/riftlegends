import { ROLES, type Role, type Side } from "@rift-legends/contracts";
import ganks from "../../content/real/pro-ganks.json";
import { weighted } from "../../rng/helpers";
import type { Rng } from "../../rng/streams";
import { meleeWeighted } from "../attribution/champion-weights";
import type { MatchState } from "../state";
import type { ContestEvent } from "./contest";

// Who dies in the trades of a gank (#1535), by the pros' gank moments
// (`pro-ganks.json`) and, in the fights, whether the side's support is melee
// (#1548).

type Zone = ContestEvent["zone"];

const { victims, gankers } = ganks.gankTrades;

/** The gank lanes, in the order of the pros' tables of roles. */
const GANK_LANES: readonly string[] = ["lane-top", "lane-mid", "lane-bot"];

/**
 * Who of `side` dies, among the `up`, by the pros' roles in the moments of a
 * gank in `lane` on a `first` victim (user, 14-12). With no such death in
 * the pros among the `up` (a jungler first, which no pro gank kill takes,
 * among them), by the gank lane's whatever its first victim; none if those
 * have none either. Its melee support weighs more (#1548).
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
