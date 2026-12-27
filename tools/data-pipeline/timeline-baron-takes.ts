import type { RealProBarons } from "@rift-legends/contracts/real-pro-barons";
import { baronsUp, pressing, wonFights } from "./timeline-barons.ts";
import { baseOpen } from "./timeline-closing.ts";
import { conversionWindow, playersUp } from "./timeline-stats.ts";
import type { GameDigest } from "./timelines.ts";

// How the pros take a baron (#2005). The 60 s after a team fight are its
// winner's: he goes for the baron or leaves it once per fight, whether the
// rival is back or not. Away from them it falls at a rate a second, apart after
// a lone kill. The simulation tells the same seconds apart (`baronAlone`).

type Rates = RealProBarons["quiet"];
type Fights = RealProBarons["fights"];
type Baron = ReturnType<typeof baronsUp>[number];

/** Where the spans of the first baron start after 20:00, and the one of the later. */
const firstSpans = [21 * 60, 24 * 60, 25 * 60, 30 * 60];
const laterSpans = [30 * 60];

const spanOf = (starts: readonly number[], second: number) =>
	starts.filter((from) => second >= from).length;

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

const isChoice = (fight: Fight) => !fight.lone && fight.lead > 0;

/** How the pros take the baron in `games`: see the module. */
export function baronTakes(
	games: readonly GameDigest[],
): Pick<RealProBarons, "quiet" | "picked" | "fights"> {
	const quiet = noRates();
	const picked = noRates();
	const fights = noFights();
	for (const game of games) {
		const won = fightsWon(game);
		for (const baron of baronsUp(game)) {
			exposeAway(quiet, picked, game, won, baron);
			countChoices(fights, game, won, baron);
		}
	}
	return {
		quiet: withChance(quiet),
		picked: withChance(picked),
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

/** Adds the seconds `baron` was up away from the 60 s after a team fight. */
function exposeAway(
	quiet: ReturnType<typeof noRates>,
	picked: ReturnType<typeof noRates>,
	game: GameDigest,
	won: readonly Fight[],
	baron: Baron,
) {
	for (const { order, span: index, picker, fell } of away(game, won, baron)) {
		const span = (picker ? picked : quiet)[order][index];
		if (!span) continue;
		span.upSeconds++;
		if (fell) span.taken++;
	}
}

/**
 * The seconds `baron` was up away from the 60 s after a team fight, with the
 * team that has more players up after a lone kill, if one does.
 */
function* away(game: GameDigest, won: readonly Fight[], baron: Baron) {
	const press = pressing(game);
	const [order, starts] =
		baron.index === 0
			? (["first", firstSpans] as const)
			: (["later", laterSpans] as const);
	for (let second = baron.from + 1; second <= baron.to; second++) {
		const fight = fightAt(won, second);
		if (fight && isChoice(fight)) continue;
		const pressed = press(second);
		yield {
			order,
			span: spanOf(starts, second),
			second,
			picker: pressed?.lone ? pressed.winner : undefined,
			fell: baron.fell && second === baron.to,
		};
	}
}

/** As `away`, every baron of `game`. */
export function baronSeconds(game: GameDigest) {
	const won = fightsWon(game);
	return baronsUp(game).flatMap((baron) => [...away(game, won, baron)]);
}

/** The fights whose winner could go for `baron`, and whether he took it. */
function* choices(game: GameDigest, won: readonly Fight[], baron: Baron) {
	const taker = game.objectives.find(
		([at, kind]) => kind === "baron" && at === baron.to,
	)?.[2];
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
	isChoice(fight) &&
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
