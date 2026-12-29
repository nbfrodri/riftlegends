import {
	PLAYER_PERSONALITIES,
	type PlayerContract,
	type PlayerRequest,
	type PlayerRequestKind,
} from "@rift-legends/contracts";
import { indexContent } from "../content/content-index";
import { decidePlayerOffer } from "../market/decision";
import type { Career } from "./career";
import { lastWindow, seasonWindows } from "./market-calendar";
import type { MarketStep } from "./market-deals";
import {
	contractOf,
	everyone,
	isUsers,
	type MarketPlayer,
	type MarketState,
	offerFrom,
	playerIn,
	situationOf,
} from "./market-people";
import { type benchedIn, rulesFor, wantsRenewal } from "./request-thresholds";

// Who asks the user's club for something, and for what (plan 17, R1 to R3;
// #1618): to renew, to play more or to leave.

/** The days the user has to answer. */
const REQUEST_DAYS = 28;

type Market = Career["market"];
type PlayerId = PlayerContract["player"];

export const withMarket = (
	career: Career,
	market: Partial<Market>,
): Career => ({
	...career,
	market: { ...career.market, ...market },
});

/** Only the club's own remember how it treated them. */
export function forgetOthers(state: MarketState): Career {
	const { career } = state;
	const treated = Object.entries(career.market.treatment);
	if (!treated.length) return career;
	const mine = new Set<string>(
		everyone(state.season)
			.filter(({ team }) => isUsers(career, team))
			.map(({ id }) => id),
	);
	return withMarket(career, {
		treatment: Object.fromEntries(treated.filter(([id]) => mine.has(id))),
	});
}

/** Whether a no to a request unsettles him: he wants to leave (R3). */
export const refusalUpsets = (
	{ market }: Career,
	{ kind, player }: PlayerRequest,
) => kind === "leave" && !market.unsettled.includes(player);

export const isMine = (career: Career, player: MarketPlayer | undefined) =>
	player !== undefined && isUsers(career, player.team);

export const isStarter = (
	{ season }: MarketState,
	{ id, team, role }: MarketPlayer,
) =>
	team !== null &&
	indexContent(season.content.content).rosters.get(team)?.get(role)?.id === id;

/** The last window of the user's league to open, and the day it did. */
export function windowOf({ career, season, day }: MarketState) {
	const league = season.graph.teams.get(career.team)?.competition;
	const own = seasonWindows(season).filter(
		(window) => window.league === league,
	);
	const window = lastWindow(own, day);
	return { window, openDay: own[window]?.openDay ?? day };
}

/**
 * What taking `player` off the market costs, if he was promised in this window
 * to be on it (R3): it unsettles him or, if he is already, only his trust.
 */
export function promiseTo(state: MarketState, player: string) {
	const { career } = state;
	const { window } = windowOf(state);
	const promised = career.market.requests.find(
		(request) =>
			request.player === player &&
			request.kind === "leave" &&
			request.status === "met" &&
			request.window === window,
	);
	if (!promised || !career.market.listed.includes(promised.player)) return null;
	return refusalUpsets(career, promised) ? "upsets" : "remembers";
}

/**
 * How he sees his club: its place and his salary as if he were free to choose
 * them, plus what ties him to it. Below his threshold, he wants out (R3).
 */
export function outlook(
	state: MarketState,
	player: MarketPlayer,
	window: number,
	missedSeason = false,
) {
	const { team } = state.career;
	const situation = situationOf(state, player, team, window);
	const { current } = situation;
	// Whoever has no contract as a player is only on the staff.
	if (!current) return null;
	const decision = decidePlayerOffer(
		{ ...situation, current: null },
		{
			...offerFrom(state, player, team, {
				id: "stay",
				salary: current.salary,
				years: 1,
			}),
			// He already has his place and his salary: no limit applies.
			rules: { minimumSalary: 0, maxRosterSize: Number.MAX_SAFE_INTEGER },
		},
	);
	if (decision.answer === "league-rule") return null;
	const { weights } = PLAYER_PERSONALITIES[player.personality];
	const ties = (current.yearsAtClub + current.requestsMet) * weights.loyalty;
	const rules = rulesFor(player.personality);
	const ignoredAmbition =
		rules.ignoreAmbitionLoss &&
		decision.components.some((c) => c.factor === "ambition" && c.points < 0);
	const components = decision.components.map((component) => {
		if (component.factor === "loyalty") return { ...component, points: ties };
		if (component.factor === "ambition" && ignoredAmbition)
			return { ...component, points: 0 };
		return component;
	});
	const utility = components.reduce((sum, part) => sum + part.points, 0);
	const extra = missedSeason ? rules.missedSeasonPoints : 0;
	return {
		wantsOut: utility < decision.threshold + extra,
		ordinaryStay: utility >= decision.threshold,
		ignoredAmbition,
		components,
		fairSalary: situation.fairSalary,
	};
}

/** What is asked as a window opens; `null` between openings. */
type Opening = {
	readonly benched: ReturnType<typeof benchedIn>;
	readonly missedSeason?: boolean;
} | null;

/** What he asks for: to leave first, and then what he minds more (R4). */
function wish(
	state: MarketState,
	player: MarketPlayer,
	{
		opening,
		window,
		wantsOut,
		fairSalary,
	}: {
		opening: Opening;
		window: number;
		wantsOut: boolean;
		fairSalary: number;
	},
): PlayerRequestKind | null {
	const { career, season } = state;
	const { listed, joined, requests } = career.market;
	const asked = (kind: PlayerRequestKind, since: number) =>
		requests.some(
			(other) =>
				other.player === player.id &&
				other.kind === kind &&
				other.window >= since,
		);
	const settlingIn = joined[player.id] === season.year;
	if (wantsOut) {
		return settlingIn || listed.includes(player.id) || asked("leave", window)
			? null
			: "leave";
	}
	if (!opening) return null;
	const { untilSeason = 0, salary = 0 } = contractOf(state, player.id) ?? {};
	const renews =
		!asked("renew", 0) &&
		wantsRenewal(
			player.personality,
			untilSeason - season.year + 1,
			salary,
			fairSalary,
		);
	const sits =
		!(window === 0 && settlingIn) &&
		!isStarter(state, player) &&
		opening.benched(player.id, player.personality);
	const { minutes, loyalty } = PLAYER_PERSONALITIES[player.personality].weights;
	if (sits && (!renews || minutes > loyalty)) return "minutes";
	return renews ? "renew" : null;
}

/** What `player` asks for today, if anything, and how he sees his club. */
function requestOf(
	state: MarketState,
	player: MarketPlayer,
	{ opening, window }: { opening: Opening; window: number },
) {
	const upset = state.career.market.unsettled.includes(player.id);
	if (!opening && !upset) return null;
	const view = outlook(state, player, window, opening?.missedSeason);
	if (!view) return null;
	const wantsOut = upset || view.wantsOut;
	const kind = wish(state, player, {
		opening,
		window,
		wantsOut,
		fairSalary: view.fairSalary,
	});
	if (!kind) return null;
	const tipped = kind === "leave" && !upset && view.ordinaryStay;
	return {
		kind,
		components: view.components,
		...(tipped && { missedSeason: true as const }),
	};
}

/** What the user's players ask for on the day of `state`. */
export function ask(state: MarketState, opening: Opening): MarketStep {
	const { career, season, day } = state;
	const { requests, unsettled } = career.market;
	if (!opening && !unsettled.length) return { career, facts: [] };
	const waiting = new Set(
		requests
			.filter(({ status }) => status === "open")
			.map(({ player }) => player),
	);
	const { window } = windowOf(state);
	const until = day + REQUEST_DAYS;
	const asking = everyone(season)
		.map(({ id }) => playerIn(state, id as PlayerId))
		.filter((player) => player !== undefined)
		.filter((player) => isMine(career, player) && !waiting.has(player.id))
		.flatMap((player) => {
			const request = requestOf(state, player, { opening, window });
			return request ? [{ player: player.id, ...request }] : [];
		});
	if (!asking.length) return { career, facts: [] };
	const added = asking.map(
		({ components: _, ...request }): PlayerRequest => ({
			...request,
			window,
			until,
			status: "open",
		}),
	);
	return {
		career: withMarket(career, { requests: [...requests, ...added] }),
		facts: asking.map((request) => ({
			type: "player.requested",
			...request,
			until,
		})),
	};
}
