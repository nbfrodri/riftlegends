import type { RealProBarons } from "@rift-legends/contracts/real-pro-barons";
import { type Case, logit } from "./logit.ts";
import { leadOf } from "./timeline-baron-gold.ts";
import {
	baronBuff,
	fightGap,
	fightsOf,
	fightWinner,
	playersUp,
} from "./timeline-stats.ts";
import type { GameDigest } from "./timelines.ts";

/** The fights of `game` with a winner and two deaths or more while a baron is on, seen from its holder. */
function heldFights(game: GameDigest): Case[] {
	const up = playersUp(game);
	return fightsOf(game.deaths).flatMap((deaths) => {
		const winner = fightWinner(deaths);
		const from = deaths[0]?.[0] ?? 0;
		// A death within the gap of the baron is of the fight for it.
		const holder = game.objectives
			.filter(
				([at, kind]) =>
					kind === "baron" && from - at > fightGap && from - at <= baronBuff,
			)
			.at(-1)?.[2];
		if (!winner || !holder || deaths.length < 2) return [];
		const rival = holder === 100 ? 200 : 100;
		const more = up(holder, from - 1) - up(rival, from - 1);
		return [
			{ known: [1, leadOf(game, holder, from), more], won: winner === holder },
		];
	});
}

/**
 * How the fights with a baron on go to its holder (#2069): what having it adds
 * to the log odds with level gold and as many up, and what each 1 % of gold
 * ahead does.
 */
export function baronFights(
	games: readonly GameDigest[],
): RealProBarons["holder"] {
	const [edge = 0, perPercent = 0] = logit(games.flatMap(heldFights), 3);
	return {
		edge: Math.round(10_000 * edge),
		perPercent: Math.round(10_000 * perPercent),
	};
}
