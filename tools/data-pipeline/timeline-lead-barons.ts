import type { RealProLeads } from "@rift-legends/contracts/real-pro-leads";
import { type Case, logit } from "./logit.ts";
import { leadOf } from "./timeline-baron-gold.ts";
import { baronChoices, pickChoices } from "./timeline-baron-takes.ts";
import {
	absences,
	baronBuff,
	conversionWindow,
	fightGap,
	fightsOf,
	fightWinner,
	playersUp,
	roleOf,
	teamOf,
} from "./timeline-stats.ts";
import type { GameDigest, Team } from "./timelines.ts";

// What makes the pros go for a baron, past the players up and the minute, and
// what the elder is worth in a fight (#2073).

/** Seconds of the elder's buff, and those after it in which a death is of the fight for it. */
const elderBuff = 150;
const elderGap = 5;
/** Where the fights of `elderEdge` count from: no baron before it. */
const fightsFrom = 20 * 60;
/** A side's dragons that give its soul: the next one is an elder. */
const soulDragons = 4;
type Picks = RealProLeads["baronAfterPick"];
/** Seconds of each part of the minute after a lone kill in `baronAfterPick`. */
const pickPart = 10;

/** `rows` as cases that start from the share of their own cell, without the cells that always end alike. */
function overShare(
	rows: readonly { cell: string; known: readonly number[]; won: boolean }[],
) {
	return [...new Set(rows.map(({ cell }) => cell))].flatMap((cell): Case[] => {
		const own = rows.filter((row) => row.cell === cell);
		const won = own.filter((row) => row.won).length;
		if (won === 0 || won === own.length) return [];
		const from = Math.log(won / (own.length - won));
		return own.map((row) => ({ known: row.known, from, won: row.won }));
	});
}

/** What `logOdds` multiply the odds by, per 10,000. */
const oddsBp = (logOdds = 0) => Math.round(10_000 * Math.exp(logOdds));

/**
 * How the odds of the first baron after a won fight grow with the winner's
 * gold, over those of all the fights with as many up in that span. With one
 * player up the spans go together, as in the core: they have few fights.
 */
export function baronAfterFight(
	games: readonly GameDigest[],
): RealProLeads["baronAfterFight"] {
	const chosen = games.flatMap((game) =>
		baronChoices(game)
			.filter(({ first }) => first)
			.map(({ span, lead, fight, taken }) => ({
				cell: lead === 1 ? "one" : `${lead} ${span}`,
				known: [1, leadOf(game, fight.winner, fight.last)],
				won: taken,
			})),
	);
	const [level, slope] = logit(overShare(chosen), 2);
	return { levelBp: oddsBp(level), perPercentBp: oddsBp(slope) };
}

/**
 * How often a lone kill gives its side the baron within 60 s, and when: one
 * choice per kill, by span, the first apart from the later ones; and what the
 * side's gold and the rival's jungler dead do to the odds of that share.
 */
export function baronAfterPick(games: readonly GameDigest[]): Picks {
	const picks = games.flatMap((game) => {
		const junglers = absences(game).filter(
			({ pid }) => roleOf(pid) === "jungle",
		);
		return pickChoices(game).map((pick) => ({
			...pick,
			gold: leadOf(game, pick.winner, pick.last),
			unguarded: junglers.some(
				({ pid, from, to }) =>
					teamOf(pid) !== pick.winner && from <= pick.last && pick.last < to,
			),
		}));
	});
	const taken = picks.flatMap(({ after }) => (after ? [after] : []));
	const seconds = Array.from(
		{ length: conversionWindow / pickPart },
		(_, part) =>
			taken.filter((after) => Math.ceil(after / pickPart) === part + 1).length,
	);
	const shares = (order: "first" | "later", spans: number) =>
		Array.from({ length: spans }, (_, span) => {
			const own = picks.filter(
				(pick) => pick.order === order && pick.span === span,
			);
			return [own.filter(({ after }) => after).length, own.length];
		});
	const [first, firstGold, later, laterGold, jungler] = logit(
		overShare(
			picks.map(({ order, span, gold, unguarded, after }) => ({
				cell: `${order} ${span}`,
				known: [
					...(order === "first" ? [1, gold, 0, 0] : [0, 0, 1, gold]),
					Number(unguarded),
				],
				won: after !== undefined,
			})),
		),
		5,
	);
	return {
		first: shares("first", 5) as Picks["first"],
		later: shares("later", 2) as Picks["later"],
		seconds: seconds as Picks["seconds"],
		gold: {
			first: { levelBp: oddsBp(first), perPercentBp: oddsBp(firstGold) },
			later: { levelBp: oddsBp(later), perPercentBp: oddsBp(laterGold) },
		},
		junglerBp: oddsBp(jungler),
	};
}

/** The side whose soul a game has and since when, and the elders after it. */
function soulOf(game: GameDigest) {
	const dragons = { 100: 0, 200: 0 };
	const falls = game.objectives.filter(([, kind]) => kind === "dragon");
	const index = falls.findIndex(([, , team]) => ++dragons[team] >= soulDragons);
	return index < 0
		? { soul: undefined, elders: [] }
		: { soul: falls[index], elders: falls.slice(index + 1) };
}

/** 1 for blue's, −1 for red's and 0 for nobody's. */
const signOf = (team: Team | undefined) =>
	team === undefined ? 0 : team === 100 ? 1 : -1;

/** The fights of two deaths or more with a winner, seen from blue, by what each side has when they start. */
function buffedFights(game: GameDigest): Case[] {
	const up = playersUp(game);
	const { soul, elders } = soulOf(game);
	const barons = game.objectives.filter(([, kind]) => kind === "baron");
	return fightsOf(game.deaths).flatMap((deaths) => {
		const at = deaths[0]?.[0] ?? 0;
		const winner = fightWinner(deaths);
		if (!winner || deaths.length < 2 || at < fightsFrom) return [];
		const holder = (
			taken: GameDigest["objectives"],
			gap: number,
			lasts: number,
		) =>
			taken
				.filter(([from]) => at - from >= gap && at - from <= lasts)
				.at(-1)?.[2];
		const baron = signOf(holder(barons, fightGap + 1, baronBuff));
		const elder = signOf(holder(elders, elderGap, elderBuff));
		const gold = leadOf(game, 100, at);
		const on = baron !== 0 || elder !== 0;
		const more = up(100, at - 1) - up(200, at - 1);
		const souled = soul && soul[0] <= at ? signOf(soul[2]) : 0;
		return [
			{
				known: [elder, baron, on ? gold : 0, on ? 0 : gold, more, souled, 1],
				won: winner === 100,
			},
		];
	});
}

/** The log odds the elder's buff adds in a fight, per 10,000, with the baron, the gold, the players up, the soul and blue's side apart. */
export function elderEdge(games: readonly GameDigest[]): RealProLeads["elder"] {
	const [elder = 0] = logit(games.flatMap(buffedFights), 7);
	return Math.round(10_000 * elder);
}
