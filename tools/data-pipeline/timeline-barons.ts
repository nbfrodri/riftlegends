import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import { coreRules as rules } from "../../packages/core/pipeline.ts";
import { baseOpen } from "./timeline-closing.ts";
import {
	bp,
	conversionWindow,
	fightsOf,
	fightWinner,
	playersUp,
} from "./timeline-stats.ts";
import type { GameDigest, Team } from "./timelines.ts";

// The pros' barons (#1254): how many fall in a game, how often one falls
// without a won fight before it, and how often the winner of a fight goes for
// the baron that is up instead of something else. A winner presses his numbers
// while he has more players up, for 60 s at most: the simulation leaves out the
// same seconds (`pressesNumbers`).

type Barons = RealTimelines["bands"]["k35"]["baron"];
type Three<T> = [T, T, T];

/** The last bucket of `perGame`: five barons or more. */
const mostBarons = 5;
const nexusTier = 4;

/** 20:00 to 25:00, to 30:00 and from there on. */
const spanOf = (second: number) =>
	second < 25 * 60 ? 0 : second < 30 * 60 ? 1 : 2;
const three = <T>(make: () => T): Three<T> => [make(), make(), make()];

/** Who presses the numbers of the last won fight at a second, and by how many players. */
type Pressing = (second: number) => { winner: Team; lead: number } | null;

function pressing(game: GameDigest): Pressing {
	const up = playersUp(game);
	const won = fightsOf(game.deaths).flatMap((deaths) => {
		const winner = fightWinner(deaths);
		const last = deaths.at(-1)?.[0];
		return winner && last !== undefined ? [{ last, winner }] : [];
	});
	return (second) => {
		const fight = won.filter(({ last }) => last < second).at(-1);
		if (!fight || second > fight.last + conversionWindow) return null;
		const { winner } = fight;
		const lead = up(winner, second) - up(winner === 100 ? 200 : 100, second);
		return lead > 0 ? { winner, lead } : null;
	};
}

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
		const press = pressing(game);
		const up = baronsUp(game);
		const bucket = Math.min(up.filter(({ fell }) => fell).length, mostBarons);
		perGame[bucket] = (perGame[bucket] ?? 0) + 1;
		for (const { from, to, fell, index } of up)
			exposeAlone(
				alone[index === 0 ? "first" : "later"],
				press,
				from,
				to,
				fell,
			);
	}
	return {
		perGame: perGame as Barons["perGame"],
		alone: { first: withChance(alone.first), later: withChance(alone.later) },
		afterFight: baronShares(games),
	};
}

/**
 * The baron among what the winners take with it up, by the players they have up
 * over the rival as they take it (1, 2, 3 or more): with the base shut also by
 * span, the first of the game apart from the rest.
 */
function baronShares(games: readonly GameDigest[]): Barons["afterFight"] {
	const takes = games.flatMap((game) => {
		const up = baronsUp(game);
		return takesOf(game).flatMap((take) => {
			const baron = up.find(({ from, to }) => from <= take.at && take.at <= to);
			return baron ? [{ ...take, first: baron.index === 0 }] : [];
		});
	});
	const byLead = (cell: (take: (typeof takes)[number]) => boolean) =>
		[1, 2, 3].map((lead) => {
			const own = takes.filter((take) => take.lead === lead && cell(take));
			const barons = own.filter(({ kind }) => kind === "baron").length;
			return { barons, takes: own.length, bp: bp(barons, own.length) };
		}) as Barons["afterFight"]["open"];
	const bySpan = (first: boolean) =>
		[0, 1, 2].map((span) =>
			byLead(
				(take) =>
					!take.open && take.first === first && spanOf(take.at) === span,
			),
		) as Barons["afterFight"]["first"];
	return {
		first: bySpan(true),
		later: bySpan(false),
		open: byLead(({ open }) => open),
	};
}

/**
 * Adds a baron up from `from` to `to` to its spans. While the winner of a
 * fight presses his numbers it is out, takes and seconds: there it cannot be
 * told from a conversion, as with the dragon (#1347).
 */
function exposeAlone(
	spans: Three<{ taken: number; upSeconds: number }>,
	press: Pressing,
	from: number,
	to: number,
	fell: boolean,
) {
	for (let second = from + 1; second <= to; second++) {
		if (press(second)) continue;
		const span = spans[spanOf(second)];
		if (!span) continue;
		span.upSeconds++;
		if (fell && second === to) span.taken++;
	}
}

/**
 * What the winner of a fight takes while he presses his numbers, and whether
 * the rival's base was open. The nexus towers are out: there he goes for the
 * end (#1474).
 */
function takesOf(game: GameDigest) {
	const press = pressing(game);
	return game.objectives.flatMap(([at, kind, team]) => {
		const pressed = press(at);
		if (pressed?.winner !== team) return [];
		const nexus = game.turrets.some(
			([fell, owner, , tier]) =>
				fell === at && owner !== team && tier === nexusTier,
		);
		if (nexus) return [];
		const lead = Math.min(pressed.lead, 3);
		return [{ at, kind, lead, open: baseOpen(game, team, at - 1) }];
	});
}

/** The chance of each span in a whole minute, at a constant rate. */
const withChance = (spans: Three<{ taken: number; upSeconds: number }>) =>
	spans.map((span) => ({
		...span,
		perMinuteBp: span.upSeconds
			? Math.round(10_000 * (1 - Math.exp((-span.taken * 60) / span.upSeconds)))
			: 0,
	})) as Barons["alone"]["first"];
