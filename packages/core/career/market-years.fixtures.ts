import { quickDay } from "../competition/quick-season.fixtures";
import { projectSchedule } from "../competition/season-views";
import { careerCore, type Fact } from "./career.fixtures";
import { careerOf, change, type MarketGame, marketOf } from "./market.fixtures";
import { playMarket } from "./market-rounds";
import { squadsOf, vacanciesOf } from "./market-squads";
import { nextDay, restOn } from "./season-days";

// Whole years of the market without playing the games: each series has a
// made-up result (`quickDay`), and the market is the career's own.

export const USER = "G2 Esports";

/** The career of `team`'s manager in 2026, with the facts that open it. */
export function realMarket(
	seed: number,
	team = USER,
): MarketGame & { readonly created: readonly Fact[] } {
	const game = careerCore();
	const created = game.send("career.create", {
		team,
		content: "real",
		seed,
	});
	return { ...game, created };
}

export interface MarketDay {
	readonly game: MarketGame;
	readonly day: number;
	readonly facts: readonly Fact[];
	/** The clubs that play a series on `day`. */
	readonly playing: ReadonlySet<string>;
}

/**
 * Plays the season in play to its end, or up to `last`, resting on the market's
 * days without series; `each` looks before a day is played.
 */
export function playYear(
	game: MarketGame,
	each: (now: MarketDay) => void = () => {},
	last?: number,
): Fact[] {
	const facts: Fact[] = [];
	for (;;) {
		const { season } = marketOf(game);
		const day = nextDay(careerOf(game).season);
		if (day === undefined || (last !== undefined && day > last)) return facts;
		const step = playMarket(careerOf(game), day);
		change(game, step.career);
		const told = step.facts.map((fact) => ({ ...fact }) as Fact);
		facts.push(...told);
		const today = projectSchedule(season).filter(
			(slot) => slot.status !== "played" && slot.day === day,
		);
		each({
			game,
			day,
			facts: told,
			playing: new Set(
				today.flatMap(({ teams }) =>
					(teams ?? []).filter((team) => team !== null),
				),
			),
		});
		const session = careerOf(game).season;
		if (!session.season) return facts;
		const next = today.length
			? quickDay(session.season)
			: restOn(session.season, day);
		if (!next) return facts;
		change(game, { season: { ...session, season: next.season } });
	}
}

/** The clubs that lack a position. */
export const shortClubs = (game: MarketGame) =>
	[...squadsOf(marketOf(game)).clubs.values()]
		.filter((squad) => vacanciesOf(squad).length)
		.map(({ team }) => team);
