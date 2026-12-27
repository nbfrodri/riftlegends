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
	absences,
	conversionWindow,
	fightsOf,
	fightWinner,
	hasNumbers,
	type PlayersUp,
	teamOf,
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
/** The dead whose return tells how long the winner has: the third latest, with three or more. */
const backInTime = 3;
/** Seconds that one has left in the cells of `closings.shares`: as many end as with fewer than three dead. */
const usualLeft = 40;
/** Defenders up from one to four, and the turret that is a nexus tower. */
const mostDefenders = 4;
const nexusTier = 4;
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
		const left = secondsLeft(game, rival(team), last);
		return [{ last, lead, open: open(last + 1), left, ends }];
	});
}

/** Seconds from `at` until the third latest of the dead of `team` is back, over the usual; 0 with fewer dead. */
function secondsLeft(game: GameDigest, team: Team, at: number) {
	const back = absences(game)
		.filter(
			({ pid, from, to }) => teamOf(pid) === team && from <= at && to > at,
		)
		.map(({ to }) => to - at)
		.sort((a, b) => b - a)[backInTime - 1];
	return back === undefined ? 0 : back - usualLeft;
}

/** The share of the fights that could end the game that do, by cell: one effect each of the lanes, the players, the minute and the seconds the third dead has left. */
export function closings(
	games: readonly GameDigest[],
): RealProLeads["closings"] {
	const effects = (open: number, lead: number, late: boolean, left: number) => [
		...[
			true,
			open === 1,
			open === 2,
			open >= 3,
			lead === 3,
			lead >= 4,
			late,
		].map(Number),
		left,
	];
	const cases: Case[] = sides(games)
		.flatMap(shutFights)
		.map(({ last, lead, open, left, ends }) => ({
			known: effects(open, lead, last >= lateFrom, left),
			won: ends,
		}));
	const slopes = logit(cases, 8);
	const share = (known: readonly number[]) => {
		const odds = known.reduce((sum, v, i) => sum + v * (slopes[i] ?? 0), 0);
		return Math.round(10_000 / (1 + Math.exp(-odds)));
	};
	return {
		shares: [false, true].map((late) =>
			[2, 3, 4].map((lead) =>
				[0, 1, 2, 3].map((open) => share(effects(open, lead, late, 0))),
			),
		) as RealProLeads["closings"]["shares"],
		perSecondBp: Math.round(10_000 * Math.exp(slopes.at(-1) ?? 0)),
	};
}

/**
 * How many of the loser die from the fight on in those that end the game, by
 * his players who were there to defend as the first nexus tower fell: up, or
 * dead since the fight. Those back later do not count past them.
 */
export function closingDefenders(
	games: readonly GameDigest[],
): RealProLeads["closingDefenders"] {
	const found = Array.from({ length: mostDefenders }, (_, i) =>
		Array.from({ length: i + 2 }, () => 0),
	);
	for (const side of sides(games)) {
		const { game, up, team } = side;
		const last = shutFights(side).find(({ ends }) => ends)?.last;
		if (last === undefined) continue;
		const tower = game.turrets.find(
			([at, owner, , tier]) =>
				at > last && owner !== team && tier === nexusTier,
		)?.[0];
		if (tower === undefined) continue;
		const fell = game.deaths.filter(
			([at, pid]) => at > last && teamOf(pid) !== team,
		);
		const before = fell.filter(([at]) => at < tower).length;
		const row = found[up(rival(team), tower - 1) + before - 1];
		if (!row) continue;
		const deaths = Math.min(fell.length, row.length - 1);
		row[deaths] = (row[deaths] ?? 0) + 1;
	}
	return found as RealProLeads["closingDefenders"];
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
