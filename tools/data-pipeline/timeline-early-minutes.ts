import type { RealProEarly } from "@rift-legends/contracts/real-pro-early";
import { hasGankKill } from "./timeline-gank-trades.ts";
import { isLaneKill } from "./timeline-kills.ts";
import { fightsOf } from "./timeline-stats.ts";
import { inLane } from "./timeline-variety.ts";
import type { GameDigest } from "./timelines.ts";

// When the pros' early plays happen (#1301): the simulation spreads each kind
// over the minutes from 2:00 to 14:00 as they do.

/** From 2:00 to 14:00, by minute. */
const from = 2 * 60;
const minutes = 12;

/** The minute from 2:00 that `second` falls in, as an index, or -1 out of them. */
function minuteAt(second: number) {
	const minute = Math.floor((second - from) / 60);
	return minute < minutes ? Math.max(minute, -1) : -1;
}

/**
 * Whether a fight that starts from 2:00 to 14:00 is one of `earlyTrades`: two
 * or more deaths, not all in a lane and without a gank kill (K20, #1535).
 */
export const isEarlySkirmish = (
	game: GameDigest,
	deaths: GameDigest["deaths"],
) =>
	deaths.length >= 2 &&
	minuteAt(deaths[0]?.[0] ?? 0) >= 0 &&
	!inLane(game, deaths) &&
	!hasGankKill(game, deaths);

/** How many of `seconds` fall in each minute. */
const byMinute = (seconds: readonly number[]) =>
	Array.from(
		{ length: minutes },
		(_, i) => seconds.filter((second) => minuteAt(second) === i).length,
	);

/** The deaths, gank moments, skirmishes and lane kills by the minute they start in. */
export function earlyMinutes(
	games: readonly GameDigest[],
): Pick<RealProEarly, "deaths" | "ganks" | "skirmishes" | "laneKills"> {
	const starts = (
		counts: (game: GameDigest, deaths: GameDigest["deaths"]) => boolean,
	) =>
		byMinute(
			games.flatMap((game) =>
				fightsOf(game.deaths)
					.filter((deaths) => counts(game, deaths))
					.map((deaths) => deaths[0]?.[0] ?? 0),
			),
		);
	return {
		deaths: byMinute(
			games.flatMap((game) => game.deaths.map(([second]) => second)),
		),
		ganks: starts(hasGankKill),
		skirmishes: starts(isEarlySkirmish),
		laneKills: byMinute(
			games.flatMap((game) =>
				game.kills.filter(isLaneKill).map(([second]) => second),
			),
		),
	};
}
