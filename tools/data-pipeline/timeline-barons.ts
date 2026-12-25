import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { coreRules as rules } from "../../packages/core/pipeline.ts";
import {
	bp,
	conversionWindow,
	fightsOf,
	fightWinner,
	playersUp,
} from "./timeline-stats.ts";
import type { GameDigest, Team } from "./timelines.ts";

// The pros' barons (#1254): how many fall in a game and how often the winner of
// a fight takes the one that is up. A winner presses his numbers while he has
// more players up, for 60 s at most, as in the simulation (`pressesNumbers`).
// `timeline-baron-takes.ts` tells how they go for it.

type Barons = RealTimelines["bands"]["k35"]["baron"];

/** The last bucket of `perGame`: five barons or more. */
const mostBarons = 5;

/**
 * Who presses the numbers of the last won fight at a second, by how many
 * players, whether that fight was a lone kill and the second of its last death.
 */
type Pressing = (
	second: number,
) => { winner: Team; lead: number; lone: boolean; last: number } | null;

/** The fights with a winner, in order: when each ends and whether it was a lone kill. */
export const wonFights = (game: GameDigest) =>
	fightsOf(game.deaths).flatMap((deaths) => {
		const winner = fightWinner(deaths);
		const last = deaths.at(-1)?.[0];
		return winner && last !== undefined
			? [{ last, winner, lone: deaths.length === 1 }]
			: [];
	});

export function pressing(game: GameDigest): Pressing {
	const up = playersUp(game);
	const won = wonFights(game);
	return (second) => {
		const fight = won.filter(({ last }) => last < second).at(-1);
		if (!fight || second > fight.last + conversionWindow) return null;
		const { winner, lone, last } = fight;
		const lead = up(winner, second) - up(winner === 100 ? 200 : 100, second);
		return lead > 0 ? { winner, lead, lone, last } : null;
	};
}

/** Each baron of the game from its spawn until it falls or the game ends. */
export function baronsUp(game: GameDigest) {
	const { first, respawn } = rules.objectives.baron;
	const falls = game.objectives.flatMap(([at, kind]) =>
		kind === "baron" ? [at] : [],
	);
	return [...falls, game.end].flatMap((to, index) => {
		const from = index === 0 ? first : (falls[index - 1] as number) + respawn;
		return from < to ? [{ from, to, fell: index < falls.length, index }] : [];
	});
}

/** The barons of `games`: see the module. */
export function baronTimings(games: readonly GameDigest[]): Barons {
	const perGame = Array.from({ length: mostBarons + 1 }, () => 0);
	for (const game of games) {
		const falls = baronsUp(game).filter(({ fell }) => fell).length;
		const bucket = Math.min(falls, mostBarons);
		perGame[bucket] = (perGame[bucket] ?? 0) + 1;
	}
	return { perGame: perGame as Barons["perGame"], won: wonWithBaron(games) };
}

/**
 * The fights won with the baron up, a lone kill or more, and the barons their
 * winner takes within 60 s: each baron once, for the last of them.
 */
function wonWithBaron(games: readonly GameDigest[]): Barons["won"] {
	const fights = games.flatMap((game) => {
		const up = baronsUp(game);
		const own = wonFights(game)
			.filter(({ last }) =>
				up.some(({ from, to }) => from <= last && last < to),
			)
			.map((fight) => ({ ...fight, barons: 0 }));
		for (const [at, kind, team] of game.objectives) {
			if (kind !== "baron") continue;
			const fight = own
				.filter(
					({ last, winner }) =>
						winner === team && last <= at && at <= last + conversionWindow,
				)
				.at(-1);
			if (fight) fight.barons++;
		}
		return own;
	});
	const share = (lone: boolean) => {
		const own = fights.filter((fight) => fight.lone === lone);
		const barons = own.reduce((sum, fight) => sum + fight.barons, 0);
		return { fights: own.length, barons, bp: bp(barons, own.length) };
	};
	return { lone: share(true), more: share(false) };
}
