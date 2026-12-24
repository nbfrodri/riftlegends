import {
	type MarketNegotiation,
	marketFacts,
	money,
	type PlayerContract,
	type PlayerPersonality,
	playerContract,
} from "@rift-legends/contracts";
import type { SeasonContent } from "../competition/handlers";
import { packagedDraftContent } from "../content";
import { limitsLeft } from "../finance/limits";
import { max } from "../math/int";
import { CONTENT_VERSION } from "../version";
import type { Career } from "./career";
import { careerCore, type Fact, shortLeague } from "./career.fixtures";
import { clubFinances } from "./market-budget";
import { seasonWindows } from "./market-calendar";
import { inMarket } from "./market-commands";
import { contractOf, type MarketState } from "./market-people";
import type { Round } from "./market-shortlist";
import { type ClubOffer, sendOffer } from "./negotiation";
import { dayOf } from "./waiting";

// Careers with someone to buy: every club of a league of four also has a
// substitute top, so whoever sells one still fields five players (#1617).

export type MarketGame = ReturnType<typeof careerCore>;

/** The content of the league, with the personality of every player. */
export const marketContent =
	(personality: PlayerPersonality = "balanced") =>
	(): SeasonContent => {
		const match = shortLeague(4);
		const clubs = match.teams.map(({ id }) => id);
		const { players } = packagedDraftContent;
		const tops = players.filter(
			({ id, team }) => clubs.includes(team) && id === `${team}-top`,
		);
		const subOf = (id: string) => id.replace("-top", "-sub");
		return {
			content: {
				...packagedDraftContent,
				players: [
					...players,
					...tops.map((top) => ({
						...top,
						id: subOf(top.id),
						handle: `${top.team} sub`,
						sub: true,
					})),
				].map((player) => ({ ...player, personality })),
			},
			match: {
				...match,
				players: [
					...match.players,
					...match.players
						.filter(({ id }) => id.endsWith("-top"))
						.map((top) => ({ ...top, id: subOf(top.id) })),
				],
			},
			version: CONTENT_VERSION,
		};
	};

/**
 * Forge's career, or `team`'s; `free` leaves Shoal's substitute without a club
 * and `answers` lets the user answer the players, which the app does not yet.
 */
export function marketCareer({
	personality,
	free = false,
	answers = false,
	seed = 7,
	team = "forge",
}: {
	personality?: PlayerPersonality;
	free?: boolean;
	answers?: boolean;
	seed?: number;
	team?: string;
} = {}) {
	const game = careerCore(
		{ fictional: marketContent(personality) },
		{ userAnswersPlayers: answers },
	);
	game.send("career.create", { team, content: "fictional", seed });
	if (free)
		game.move({
			type: "contract.released",
			player: "shoal-sub",
			team: "shoal",
		});
	return game;
}

export function careerOf(game: MarketGame): Career {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
}

/** Changes what the career holds, as another system would. */
export function change(game: MarketGame, patch: Partial<Career>) {
	const session = game.session();
	const career = { ...careerOf(game), ...patch };
	game.restore({ ...session, state: { ...session.state, career } });
}

/** The career as the market reads it, on the last day played. */
export function marketOf(game: MarketGame): MarketState {
	const career = careerOf(game);
	const { season } = career.season;
	if (!season) throw new Error("no season");
	return { career, season, day: dayOf(career.season) };
}

/** The round of the last day of this league's window. */
export const lastDay = (game: MarketGame): Round => ({
	windows: seasonWindows(marketOf(game).season),
	day: 4,
	until: 5,
});

/** What `team` can still commit, without what its unanswered offers hold. */
export function limitsOf(game: MarketGame, team: string) {
	const club = clubFinances(marketOf(game), team);
	if (!club) throw new Error(`${team} has no budget`);
	return limitsLeft(club);
}

/** Raises what `team` pays its mid laner by `amount`. */
export const spend = (game: MarketGame, team: string, amount: number) => {
	const { salary = 0 } = contractIn(game, `${team}-mid`) ?? {};
	sign(game, `${team}-mid`, { salary: salary + amount });
};

/** Gives `teams` money for whatever they fancy this season. */
export function enrich(game: MarketGame, ...teams: readonly string[]) {
	const { finances } = careerOf(game);
	if (!finances) throw new Error("no finances");
	const plenty = money.parse(200_000_000);
	const clubs = new Map(finances.clubs);
	for (const team of teams) {
		const club = clubs.get(team);
		if (!club) throw new Error(`${team} has no budget`);
		const { transferBudget, wageCap } = club.budget;
		const budget = {
			...club.budget,
			transferBudget: { ...transferBudget, value: plenty },
			wageCap: { ...wageCap, value: plenty },
		};
		clubs.set(team, { ...club, budget });
	}
	change(game, { finances: { ...finances, clubs } });
}

/** The career as if the season had been played up to `day`. */
export function onDay(game: MarketGame, day: number) {
	const { season } = careerOf(game);
	if (!season.season) throw new Error("no season");
	const playedDays = new Map([["a", day]]);
	change(game, {
		season: { ...season, season: { ...season.season, playedDays } },
	});
}

export const contractIn = (game: MarketGame, id: string) =>
	careerOf(game).contracts.find(
		(contract): contract is PlayerContract =>
			"player" in contract && contract.player === id,
	);

/** Signs `id` again with these terms, as an earlier season would have. */
export const sign = (
	game: MarketGame,
	id: string,
	terms: Partial<Pick<PlayerContract, "salary" | "untilSeason" | "buyout">>,
) =>
	change(game, {
		contracts: careerOf(game).contracts.map((contract) =>
			"player" in contract && contract.player === id
				? playerContract(1).parse({ ...contract, ...terms })
				: contract,
		),
	});

export const teamOf = (game: MarketGame, id: string) =>
	(
		game.season()?.season?.content.roster?.players ??
		careerOf(game).content.content.players
	).find((player) => player.id === id)?.team;

export const negotiationOf = (
	game: MarketGame,
	id: string,
	from = "forge",
): MarketNegotiation | undefined =>
	careerOf(game).market.negotiations.find(
		(offer) => "player" in offer && offer.player === id && offer.from === from,
	);

/** The answers of a block, in order, once the catalog accepts their facts. */
export function answersIn(facts: readonly Fact[]) {
	for (const fact of facts)
		if (/^market\.|^contract\.renewed/.test(fact.type))
			marketFacts.schema.parse(fact);
	return facts
		.filter(({ type }) => type === "market.offerAnswered")
		.map(({ by, answer, ask }) => ({
			by,
			answer,
			...(typeof ask === "number" && { ask }),
		}));
}

/** Runs a function of the market for any club, as its AI will (#1619). */
export function actAs<P>(
	game: MarketGame,
	run: Parameters<typeof inMarket<P>>[0],
	payload: P,
): Fact[] {
	const session = game.session();
	const done = inMarket(run)(session.state, payload);
	if (!done.ok) throw new Error(JSON.stringify(done.error));
	const facts = done.facts.map((fact, i) => ({
		...fact,
		position: session.position + i,
	}));
	game.restore({
		...session,
		position: session.position + facts.length,
		state: done.state,
	});
	return facts;
}

/** Sends `offer` as an AI club would (#1619), and returns its facts. */
export const offerBy = (game: MarketGame, offer: ClubOffer): Fact[] =>
	actAs(game, sendOffer, offer);

/** Plays the next day, with the user's series if there is one. */
export function playDay(game: MarketGame): Fact[] {
	const { day } = game.query("season.overview", {});
	const facts = game.send("season.playDay", { day: day as number });
	const pending = game.season()?.season?.pending;
	if (pending)
		facts.push(...game.send("season.simulateSeries", { series: pending }));
	return facts;
}

/** The user's offer, raised to whatever he asks; the code of a refusal. */
export function buy(game: MarketGame, id: string, how: "clause" | "price") {
	const { team: from } = careerOf(game);
	for (let salary = 900_000; ; ) {
		const state = marketOf(game);
		const buyout = contractOf(state, id)?.buyout ?? 0;
		const done = sendOffer(state, {
			from,
			player: id as PlayerContract["player"],
			fee: how === "clause" ? buyout : max(0, buyout - 1),
			salary,
			years: 2,
		});
		if (!done.ok) return done.error;
		change(game, { ...done.career });
		const { asks, status } =
			done.career.market.negotiations.find(
				(offer) => "player" in offer && offer.player === id,
			) ?? {};
		if (status !== "open" || asks?.by !== "player") return null;
		salary = asks.amount;
	}
}

/** Changes the level of some players. */
export function setLevels(
	game: MarketGame,
	changed: Readonly<Record<string, number>>,
) {
	const { season } = careerOf(game);
	const roster = season.season?.content.roster;
	if (!season.season || !roster) throw new Error("no roster");
	const players = (roster.players ?? []).map((player) => ({
		...player,
		level: changed[player.id] ?? player.level,
	}));
	const content = { ...season.season.content, roster: { ...roster, players } };
	change(game, {
		season: { ...season, season: { ...season.season, content } },
	});
}

/** As if these players had started the career in a league that is not here. */
export function startAbroad(game: MarketGame, ...ids: string[]) {
	const { content } = careerOf(game);
	const players = content.content.players.map((player) =>
		ids.includes(player.id) ? { ...player, team: "nightjar" } : player,
	);
	change(game, {
		content: { ...content, content: { ...content.content, players } },
	});
}
