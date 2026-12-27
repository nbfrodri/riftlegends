import type { RealProBarons } from "@rift-legends/contracts/real-pro-barons";
import { baronsUp, wonFights } from "./timeline-barons.ts";
import { baseOpen } from "./timeline-closing.ts";
import { conversionWindow, playersUp } from "./timeline-stats.ts";
import type { GameDigest } from "./timelines.ts";

// How the pros take a baron (#2005). The 60 s after a team fight, or after a
// lone kill (#2073), are its winner's: he goes for the baron or leaves it once,
// whether the rival is back or not. Away from them it falls at a rate a second.
// The simulation tells the same seconds apart (`baronAlone`).

type Rates = RealProBarons["quiet"];
type Fights = RealProBarons["fights"];
type Baron = ReturnType<typeof baronsUp>[number];

/** Where the spans of the first baron start after 20:00, and the one of the later. */
const firstSpans = [21 * 60, 24 * 60, 25 * 60, 30 * 60];
const laterSpans = [30 * 60];

const spanOf = (starts: readonly number[], second: number) =>
	starts.filter((from) => second >= from).length;

/** Whether `baron` is the first or a later one, and where its spans start. */
const orderOf = ({ index }: Baron) =>
	index === 0
		? ({ order: "first", starts: firstSpans } as const)
		: ({ order: "later", starts: laterSpans } as const);

/** The won fights of a game with the players its winner has up over the rival at its last death. */
function fightsWon(game: GameDigest) {
	const up = playersUp(game);
	return wonFights(game).map((fight) => ({
		...fight,
		lead:
			up(fight.winner, fight.last) -
			up(fight.winner === 100 ? 200 : 100, fight.last),
	}));
}
type Fight = ReturnType<typeof fightsWon>[number];

/** The won fight whose 60 s hold `second`: the last before it. */
function fightAt(fights: readonly Fight[], second: number) {
	const fight = fights.filter(({ last }) => last < second).at(-1);
	return fight && second <= fight.last + conversionWindow ? fight : undefined;
}

/** Whether `fight` leaves its winner with more players up: he chooses then. */
const leavesMore = (fight: Fight) => fight.lead > 0;
const isTeamChoice = (fight: Fight) => !fight.lone && leavesMore(fight);

/** How the pros take the baron in `games`: see the module. */
export function baronTakes(
	games: readonly GameDigest[],
): Pick<RealProBarons, "quiet" | "fights"> {
	const quiet = noRates();
	const fights = noFights();
	for (const game of games) {
		const won = fightsWon(game);
		for (const baron of baronsUp(game)) {
			exposeAway(quiet, won, baron);
			countChoices(fights, game, won, baron);
		}
	}
	return {
		quiet: withChance(quiet),
		fights: fights as Fights,
	};
}

/** The second barons of `games` that go to the team of the first one, and how many there are (#2069). */
export function sameTeamBarons(
	games: readonly GameDigest[],
): RealProBarons["sameTeam"] {
	const taken: [number, number] = [0, 0];
	for (const { objectives } of games) {
		const [first, second] = objectives.filter(([, kind]) => kind === "baron");
		if (!first || !second) continue;
		taken[1]++;
		if (first[2] === second[2]) taken[0]++;
	}
	return taken;
}

/** Adds the seconds `baron` was up away from the 60 s after a won fight. */
function exposeAway(
	quiet: ReturnType<typeof noRates>,
	won: readonly Fight[],
	baron: Baron,
) {
	for (const { order, span: index, fell } of away(won, baron)) {
		const span = quiet[order][index];
		if (!span) continue;
		span.upSeconds++;
		if (fell) span.taken++;
	}
}

/** The seconds `baron` was up away from the 60 s after a won fight or a lone kill that left its side with more players up. */
function* away(won: readonly Fight[], baron: Baron) {
	const { order, starts } = orderOf(baron);
	for (let second = baron.from + 1; second <= baron.to; second++) {
		const fight = fightAt(won, second);
		if (fight && leavesMore(fight)) continue;
		yield {
			order,
			span: spanOf(starts, second),
			second,
			fell: baron.fell && second === baron.to,
		};
	}
}

/** As `away`, every baron of `game`. */
export function baronSeconds(game: GameDigest) {
	const won = fightsWon(game);
	return baronsUp(game).flatMap((baron) => [...away(won, baron)]);
}

const takerOf = (game: GameDigest, baron: Baron) =>
	game.objectives.find(
		([at, kind]) => kind === "baron" && at === baron.to,
	)?.[2];

/** The fights whose winner could go for `baron`, and whether he took it. */
function* choices(game: GameDigest, won: readonly Fight[], baron: Baron) {
	const taker = takerOf(game, baron);
	const last = baron.fell ? fightAt(won, baron.to) : undefined;
	for (const fight of won) {
		if (!couldGo(game, fight, baron)) continue;
		const taken = fight === last && taker === fight.winner;
		if (!taken && endsGame(game, fight)) continue;
		yield {
			first: baron.index === 0,
			span: spanOf(firstSpans, fight.last),
			lead: Math.min(fight.lead, 3),
			fight,
			taken,
		};
	}
}

/** As `choices`, for every baron of `game`. */
export function baronChoices(game: GameDigest) {
	const won = fightsWon(game);
	return baronsUp(game).flatMap((baron) => [...choices(game, won, baron)]);
}

/**
 * The lone kills of `game` with a baron up that leave their side with more
 * players up, and the seconds after which it takes it, if it does within 60 s
 * and before it wins another fight: whether the rival kills one back or is
 * level again changes nothing (#2073). Out are those in the minute of a team
 * fight, whose winner has chosen.
 */
export function pickChoices(game: GameDigest) {
	const won = fightsWon(game);
	const chosen = (kill: Fight) =>
		won.some(
			(fight) =>
				isTeamChoice(fight) &&
				fight.last < kill.last &&
				kill.last <= fight.last + conversionWindow,
		);
	const picks = won.filter(
		(fight) => fight.lone && leavesMore(fight) && !chosen(fight),
	);
	return baronsUp(game).flatMap((baron) => {
		const taker = takerOf(game, baron);
		const { order, starts } = orderOf(baron);
		return picks
			.filter(({ last }) => baron.from <= last && last < baron.to)
			.map(({ winner, last }) => {
				const again = won.some(
					(fight) =>
						fight.winner === winner &&
						fight.last > last &&
						fight.last <= baron.to,
				);
				const after = baron.to - last;
				const taken = taker === winner && !again && after <= conversionWindow;
				return {
					order,
					span: spanOf(starts, last),
					winner,
					last,
					after: taken ? after : undefined,
				};
			});
	});
}

/** Adds the `choices` of `baron` by the players up. */
function countChoices(
	fights: ReturnType<typeof noFights>,
	game: GameDigest,
	won: readonly Fight[],
	baron: Baron,
) {
	for (const { first, span, lead, taken } of choices(game, won, baron)) {
		const cell = (first ? fights.first[span] : fights.later)?.[lead - 1];
		if (!cell) continue;
		cell[1]++;
		if (taken) cell[0]++;
	}
}

/** Whether `fight` leaves its winner the choice of `baron`: with more players up, it up and the rival's base shut. */
const couldGo = (game: GameDigest, fight: Fight, baron: Baron) =>
	isTeamChoice(fight) &&
	baron.from <= fight.last &&
	fight.last < baron.to &&
	!baseOpen(game, fight.winner, fight.last);

/** Whether the winner of `fight` ends the game in its 60 s. */
const endsGame = (game: GameDigest, { winner, last }: Fight) =>
	game.winner === winner && game.end <= last + conversionWindow;

const noRates = () => {
	const spans = (starts: readonly number[]) =>
		[0, ...starts].map(() => ({ taken: 0, upSeconds: 0 }));
	return { first: spans(firstSpans), later: spans(laterSpans) };
};
const noFights = () => {
	const leads = () => [1, 2, 3].map((): [number, number] => [0, 0]);
	return { first: [0, ...firstSpans].map(leads), later: leads() };
};

/** The chance of each span in a whole minute, at a constant rate. */
function withChance({ first, later }: ReturnType<typeof noRates>): Rates {
	const chance = (spans: typeof first) =>
		spans.map((span) => ({
			...span,
			perMinuteBp: span.upSeconds
				? Math.round(
						10_000 * (1 - Math.exp((-span.taken * 60) / span.upSeconds)),
					)
				: 0,
		}));
	return { first: chance(first), later: chance(later) } as Rates;
}
