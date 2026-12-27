import type { RealProLeads } from "@rift-legends/contracts/real-pro-leads";
import { type Case, logit } from "./logit.ts";
import { addSecond, towersOf } from "./timeline-baron-towers.ts";
import {
	buffOf,
	firstInhibitor,
	lanesOpen,
	sides,
} from "./timeline-base-sieges.ts";
import { baseOpen } from "./timeline-closing.ts";
import {
	conversionWindow,
	fightsOf,
	fightWinner,
	hasNumbers,
	type PlayersUp,
} from "./timeline-stats.ts";
import type { GameDigest, Team } from "./timelines.ts";

// What the pros do with the numbers before the base opens (#2073): the won
// fights that end the game there and then, and the first inhibitors and inner
// towers they take out of those. The simulation tells the same apart
// (`closing.ts`).

type Count = [number, number];
type Side = ReturnType<typeof sides>[number];

/** Where the fights that can end a game with the base shut count from, and their second span. */
const closesFrom = 25 * 60;
const lateFrom = 30 * 60;
/** Players up a fight needs to leave its winner to end the game. */
const leadToClose = 2;
/** Where a first inhibitor counts from, and the inner towers. */
const inhibitorFrom = 20 * 60;
const innerSpans = [15, 20, 25, 30].map((minute) => minute * 60);

const none = (): Count => [0, 0];
const rival = (team: Team): Team => (team === 100 ? 200 : 100);

/** The fights `team` won that could end the game: see `closings` of `realProLeadsSchema`. */
function shutFights({ game, up, team }: Side) {
	const open = lanesOpen(game, team);
	const outer = Math.min(...towersOf(game, team).map((lane) => lane.outer));
	return fightsOf(game.deaths).flatMap((deaths) => {
		const last = deaths.at(-1)?.[0] ?? 0;
		const lead = up(team, last) - up(rival(team), last);
		const could =
			deaths.length >= 2 &&
			fightWinner(deaths) === team &&
			lead >= leadToClose &&
			last >= closesFrom &&
			!baseOpen(game, team, last) &&
			outer <= last;
		if (!could) return [];
		const ends = game.winner === team && game.end <= last + conversionWindow;
		return [{ last, lead, open: open(last + 1), ends }];
	});
}

/** The share of the fights that could end the game that do, by cell: one effect each of the lanes, the players and the minute. */
export function closings(
	games: readonly GameDigest[],
): RealProLeads["closings"] {
	const effects = (open: number, lead: number, late: boolean) =>
		[true, open === 1, open === 2, open >= 3, lead === 3, lead >= 4, late].map(
			Number,
		);
	const cases: Case[] = sides(games)
		.flatMap(shutFights)
		.map(({ last, lead, open, ends }) => ({
			known: effects(open, lead, last >= lateFrom),
			won: ends,
		}));
	const slopes = logit(cases, 7);
	const share = (known: readonly number[]) => {
		const odds = known.reduce((sum, v, i) => sum + v * (slopes[i] ?? 0), 0);
		return Math.round(10_000 / (1 + Math.exp(-odds)));
	};
	return [false, true].map((late) =>
		[2, 3, 4].map((lead) =>
			[0, 1, 2, 3].map((open) => share(effects(open, lead, late))),
		),
	) as RealProLeads["closings"];
}

/** Whether a second is in the 60 s of a fight of `side` that ends the game. */
function closes(side: Side) {
	const from = shutFights(side).find(({ ends }) => ends)?.last;
	return (second: number) => from !== undefined && second > from;
}

/** Whether `team` has the numbers just before `second`: the deaths of a take do not count for it. */
const numbersAt = (up: PlayersUp, team: Team, second: number) =>
	hasNumbers(up, team, second - 1);

/** The first inhibitors with the numbers, without the baron and out of the fights that end the game, by lanes open. */
export function firstInhibitors(
	games: readonly GameDigest[],
): RealProLeads["firstInhibitors"] {
	const found: RealProLeads["firstInhibitors"] = [none(), none(), none()];
	for (const side of sides(games)) {
		const { game, up, team } = side;
		const first = firstInhibitor(game, team) ?? Number.POSITIVE_INFINITY;
		const open = lanesOpen(game, team);
		const closing = closes(side);
		const until = Math.min(first, game.end);
		for (let second = inhibitorFrom; second <= until; second++) {
			const rate = found[open(second) - 1];
			if (!rate || !numbersAt(up, team, second) || closing(second)) continue;
			if (buffOf(game, team, second) === "buffed") continue;
			addSecond(rate, [first], second);
		}
	}
	return found;
}

/** The inner towers without the baron and out of the fights that end the game, with the numbers and without them, by span. */
export function innerTowers(
	games: readonly GameDigest[],
): RealProLeads["innerTowers"] {
	const spans = (): RealProLeads["innerTowers"]["even"] => [
		none(),
		none(),
		none(),
		none(),
	];
	const found = { even: spans(), numbers: spans() };
	for (const side of sides(games)) {
		const { game, up, team } = side;
		const towers = towersOf(game, team);
		const closing = closes(side);
		for (let second = innerSpans[0] ?? 0; second <= game.end; second++) {
			const exposed = towers
				.filter(({ outer, inner }) => outer < second && second <= inner)
				.map(({ inner }) => inner);
			if (!exposed.length || closing(second)) continue;
			if (buffOf(game, team, second) === "buffed") continue;
			const span = innerSpans.filter((from) => second >= from).length - 1;
			const how = numbersAt(up, team, second) ? "numbers" : "even";
			addSecond(found[how][span], exposed, second);
		}
	}
	return found;
}
