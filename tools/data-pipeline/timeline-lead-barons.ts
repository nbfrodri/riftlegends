import type { RealProLeads } from "@rift-legends/contracts/real-pro-leads";
import { type Case, logit } from "./logit.ts";
import { leadOf, rateByLead } from "./timeline-baron-gold.ts";
import { baronChoices, baronSeconds } from "./timeline-baron-takes.ts";
import {
	absences,
	baronBuff,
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
/** Spans of the first baron: those of a later one come after them. */
const firstSpans = 5;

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
				gold: leadOf(game, fight.winner, fight.last),
				taken,
			})),
	);
	const cases = [...new Set(chosen.map(({ cell }) => cell))].flatMap(
		(cell): Case[] => {
			const own = chosen.filter((each) => each.cell === cell);
			const taken = own.filter((each) => each.taken).length;
			if (taken === 0 || taken === own.length) return [];
			const from = Math.log(taken / (own.length - taken));
			return own.map((each) => ({
				known: [1, each.gold],
				from,
				won: each.taken,
			}));
		},
	);
	const [level = 0, slope = 0] = logit(cases, 2);
	return {
		levelBp: Math.round(10_000 * Math.exp(level)),
		perPercentBp: Math.round(10_000 * Math.exp(slope)),
	};
}

/** How much more often a baron falls after a lone kill while the rival's jungler is down, every span at its own rate. */
export function baronAfterPick(
	games: readonly GameDigest[],
): RealProLeads["baronAfterPick"] {
	const seconds = games.flatMap((game) => {
		const junglers = absences(game).filter(
			({ pid }) => roleOf(pid) === "jungle",
		);
		return baronSeconds(game)
			.filter(({ picker }) => picker)
			.map(({ order, span, second, picker, fell }) => {
				const down = junglers.some(
					({ pid, from, to }) =>
						teamOf(pid) !== picker && from < second && second <= to,
				);
				const later = order === "later" ? firstSpans : 0;
				return { span: span + later, fell, lead: Number(down) };
			});
	});
	const { levelBp, perPointBp } = rateByLead(seconds);
	return { restBp: levelBp, junglerBp: perPointBp };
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
