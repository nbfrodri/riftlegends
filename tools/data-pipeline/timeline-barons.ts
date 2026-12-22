import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { coreRules as rules } from "../../packages/core/pipeline.ts";
import { baseOpen } from "./timeline-closing.ts";
import {
	bp,
	conversionWindow,
	fightsOf,
	fightWinner,
	teamOf,
} from "./timeline-stats.ts";
import type { GameDigest, Team } from "./timelines.ts";

// The pros' barons (#1254): how many fall in a game, how often one falls
// without a won fight before it, and how often the winner of a fight goes for
// the baron that is up instead of something else.

type Barons = RealTimelines["bands"]["k35"]["baron"];
type Three<T> = [T, T, T];

/** The last bucket of `perGame`: five barons or more. */
const mostBarons = 5;
const nexusTier = 4;

/** 20:00 to 25:00, to 30:00 and from there on. */
const spanOf = (second: number) =>
	second < 25 * 60 ? 0 : second < 30 * 60 ? 1 : 2;
const three = <T>(make: () => T): Three<T> => [make(), make(), make()];

interface WonFight {
	readonly last: number;
	readonly winner: Team;
	/** Deaths of the loser over the winner's: 0 for 1, 1 for 2, 2 for more. */
	readonly margin: number;
}

function wonFights(game: GameDigest): WonFight[] {
	return fightsOf(game.deaths).flatMap((deaths) => {
		const winner = fightWinner(deaths);
		const last = deaths.at(-1)?.[0];
		if (winner === null || last === undefined) return [];
		const own = deaths.filter(([, pid]) => teamOf(pid) === winner).length;
		return [{ last, winner, margin: Math.min(deaths.length - 2 * own, 3) - 1 }];
	});
}

const inWindow = ({ last }: WonFight, second: number) =>
	second > last && second <= last + conversionWindow;

/** Each baron of the game from its spawn until it falls or the game ends. */
function baronsUp(game: GameDigest) {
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
	const span = () => ({ taken: 0, upSeconds: 0 });
	const alone = { first: three(span), later: three(span) };
	for (const game of games) {
		const won = wonFights(game);
		const up = baronsUp(game);
		const bucket = Math.min(up.filter(({ fell }) => fell).length, mostBarons);
		perGame[bucket] = (perGame[bucket] ?? 0) + 1;
		for (const { from, to, fell, index } of up)
			exposeAlone(alone[index === 0 ? "first" : "later"], won, from, to, fell);
	}
	return {
		perGame: perGame as Barons["perGame"],
		alone: { first: withChance(alone.first), later: withChance(alone.later) },
		afterFight: baronShares(games),
	};
}

/** The baron among what the winners take with it up, by span and margin. */
function baronShares(games: readonly GameDigest[]) {
	const takes = games.flatMap((game) => {
		const up = baronsUp(game);
		return wonFights(game)
			.flatMap((fight) => takesOf(game, fight))
			.filter(({ at }) => up.some(({ from, to }) => from <= at && at <= to));
	});
	return [0, 1, 2].map((span) =>
		[0, 1, 2].map((margin) => {
			const own = takes.filter(
				(take) => spanOf(take.at) === span && take.margin === margin,
			);
			const barons = own.filter(({ kind }) => kind === "baron").length;
			return { barons, takes: own.length, bp: bp(barons, own.length) };
		}),
	) as Barons["afterFight"];
}

/**
 * Adds a baron up from `from` to `to` to its spans. The 60 s after a won
 * fight are out, takes and seconds: there it cannot be told from a
 * conversion, as with the dragon (#1347).
 */
function exposeAlone(
	spans: Three<{ taken: number; upSeconds: number }>,
	won: readonly WonFight[],
	from: number,
	to: number,
	fell: boolean,
) {
	for (let second = from + 1; second <= to; second++) {
		if (won.some((fight) => inWindow(fight, second))) continue;
		const span = spans[spanOf(second - 1)];
		if (!span) continue;
		span.upSeconds++;
		if (fell && second === to) span.taken++;
	}
}

/**
 * What the winner takes in the window of its fight. With the base open, or at
 * the nexus towers, it goes for the end and not for the baron (#1474).
 */
const takesOf = (game: GameDigest, fight: WonFight) =>
	game.objectives.flatMap(([at, kind, team]) =>
		team === fight.winner &&
		inWindow(fight, at) &&
		!baseOpen(game, team, at - 1) &&
		!game.turrets.some(
			([fell, owner, , tier]) =>
				fell === at && owner !== team && tier === nexusTier,
		)
			? [{ at, kind, margin: fight.margin }]
			: [],
	);

/** The chance of each span in a whole minute, at a constant rate. */
const withChance = (spans: Three<{ taken: number; upSeconds: number }>) =>
	spans.map((span) => ({
		...span,
		perMinuteBp: span.upSeconds
			? Math.round(10_000 * (1 - Math.exp((-span.taken * 60) / span.upSeconds)))
			: 0,
	})) as Barons["alone"]["first"];
