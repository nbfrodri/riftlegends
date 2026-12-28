import type { RealProBarons } from "@rift-legends/contracts/real-pro-barons";
import { baronsUp, wonFights } from "./timeline-barons.ts";
import { baseOpen } from "./timeline-closing.ts";
import { conversionWindow, playersUp } from "./timeline-stats.ts";
import type { GameDigest } from "./timelines.ts";

// How the pros take a baron (#2005), one channel for each (#2073). A team fight
// or a lone kill that, with it up, leaves its side with more players up is a
// choice: its side goes for the baron or leaves it once, in the 60 s after it, whether the
// rival is back or not; a lone kill in the minute of such a fight is part of
// it. The last choice before a baron is the one it belongs to. Away from them
// it falls at a rate a second. The simulation tells them apart alike
// (`packages/core/match/choices.ts`).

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

/** Whether `second` is in the 60 s after `fight`. */
const holds = ({ last }: Fight, second: number) =>
	last < second && second <= last + conversionWindow;

/** The fights and lone kills that are a choice of `baron`, among the `won` ones of its game: see the module. */
function choicesOf(won: readonly Fight[], baron: Baron) {
	const left = won.filter(
		({ lead, last }) => lead > 0 && baron.from <= last && last < baron.to,
	);
	const teams = left.filter(({ lone }) => !lone);
	return left.filter(
		({ lone, last }) => !lone || !teams.some((team) => holds(team, last)),
	);
}

/** The choice `second` belongs to, the last one before it, or none. */
const choiceAt = (chosen: readonly Fight[], second: number) =>
	chosen.filter((fight) => holds(fight, second)).at(-1);

/** The choice whose side takes `baron`, or none. */
function takenBy(game: GameDigest, chosen: readonly Fight[], baron: Baron) {
	const choice = baron.fell ? choiceAt(chosen, baron.to) : undefined;
	return choice?.winner === takerOf(game, baron) ? choice : undefined;
}

/** How the pros take the baron in `games`: see the module. */
export function baronTakes(
	games: readonly GameDigest[],
): Pick<RealProBarons, "quiet" | "fights"> {
	const quiet = noRates();
	const fights = noFights();
	for (const game of games) {
		const won = fightsWon(game);
		for (const baron of baronsUp(game)) {
			const chosen = choicesOf(won, baron);
			exposeAway(quiet, chosen, baron);
			countChoices(fights, game, chosen, baron);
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

/** Adds the seconds `baron` was up away from the 60 s after a choice. */
function exposeAway(
	quiet: ReturnType<typeof noRates>,
	chosen: readonly Fight[],
	baron: Baron,
) {
	for (const { order, span: index, fell } of away(chosen, baron)) {
		const span = quiet[order][index];
		if (!span) continue;
		span.upSeconds++;
		if (fell) span.taken++;
	}
}

/** The seconds `baron` was up away from the 60 s after a choice. */
function* away(chosen: readonly Fight[], baron: Baron) {
	const { order, starts } = orderOf(baron);
	for (let second = baron.from + 1; second <= baron.to; second++) {
		if (choiceAt(chosen, second)) continue;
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
	return baronsUp(game).flatMap((baron) => [
		...away(choicesOf(won, baron), baron),
	]);
}

const takerOf = (game: GameDigest, baron: Baron) =>
	game.objectives.find(
		([at, kind]) => kind === "baron" && at === baron.to,
	)?.[2];

/** The team fights whose winner could go for `baron`, and whether he took it. */
function* choices(game: GameDigest, chosen: readonly Fight[], baron: Baron) {
	const its = takenBy(game, chosen, baron);
	for (const fight of chosen) {
		if (!couldGo(game, fight)) continue;
		const taken = fight === its;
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
	return baronsUp(game).flatMap((baron) => [
		...choices(game, choicesOf(won, baron), baron),
	]);
}

/**
 * The lone kills of `game` that are a choice of the baron, with it up, and the
 * seconds after which their side takes it, if it does (#2073).
 */
export function pickChoices(game: GameDigest) {
	const won = fightsWon(game);
	return baronsUp(game).flatMap((baron) => {
		const chosen = choicesOf(won, baron);
		const its = takenBy(game, chosen, baron);
		const { order, starts } = orderOf(baron);
		return chosen
			.filter(({ lone }) => lone)
			.map((kill) => ({
				order,
				span: spanOf(starts, kill.last),
				winner: kill.winner,
				last: kill.last,
				after: kill === its ? baron.to - kill.last : undefined,
			}));
	});
}

/** Adds the `choices` of `baron` by the players up. */
function countChoices(
	fights: ReturnType<typeof noFights>,
	game: GameDigest,
	chosen: readonly Fight[],
	baron: Baron,
) {
	for (const { first, span, lead, taken } of choices(game, chosen, baron)) {
		const cell = (first ? fights.first[span] : fights.later)?.[lead - 1];
		if (!cell) continue;
		cell[1]++;
		if (taken) cell[0]++;
	}
}

/** Whether the winner of `fight` could go for `baron`: a team fight, with the rival's base shut. */
const couldGo = (game: GameDigest, fight: Fight) =>
	!fight.lone && !baseOpen(game, fight.winner, fight.last);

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
