import {
	PLAYER_PERSONALITIES,
	type PlayerContract,
	type PlayerPersonality,
	type PlayerRequest,
	type PlayerRequestKind,
} from "@rift-legends/contracts";
import { stageDays } from "../competition/calendar-windows";
import type { RunningSeason } from "../competition/handlers";
import { splitsOf } from "../competition/stage-model";
import { indexContent } from "../content/content-index";
import { decidePlayerOffer } from "../market/decision";
import { max } from "../math/int";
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

// Who asks the user's club for something, and for what (plan 17, R1 to R3;
// #1618): to renew, to play more or to leave.

/** The days the user has to answer. */
const REQUEST_DAYS = 28;

const rulesFor = (personality: PlayerPersonality) =>
	PLAYER_PERSONALITIES[personality].effects.requests;

type Market = Career["market"];
type PlayerId = PlayerContract["player"];

export const withMarket = (
	career: Career,
	market: Partial<Market>,
): Career => ({
	...career,
	market: { ...career.market, ...market },
});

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
 * Whether he sat out enough series of the club's last split to
 * end by `day` (R2). Nobody joins between a split's end and the next window.
 */
export function benchedIn(season: RunningSeason, team: string, day: number) {
	const league = season.formats.find(
		({ id }) => id === season.graph.teams.get(team)?.competition,
	);
	const splits = (league ? splitsOf(league) : [])
		.map(([, stages]) => ({
			ids: new Set(stages.map(({ id }) => id)),
			end: stages
				.map((stage) => stageDays(stage.window, season.year).endDay)
				.reduce(max, 0),
		}))
		.filter(({ end }) => end <= day)
		.sort((a, b) => a.end - b.end);
	const last = splits.at(-1);
	const series = [...season.records.values()].filter(
		({ competition, stage, teams }) =>
			competition === league?.id &&
			last?.ids.has(stage) &&
			teams.includes(team),
	);
	return (player: string, personality: PlayerPersonality = "balanced") => {
		const played = series.filter(({ games }) =>
			games.some(({ lines }) => lines.some((line) => line.player === player)),
		);
		const missed = series.length - played.length;
		return missed * rulesFor(personality).benchDivisor > series.length;
	};
}

/** As for board objectives, the last stage of each split is its playoff. */
export function missedPostseason(season: RunningSeason, team: string) {
	const league = season.formats.find(
		({ id }) => id === season.graph.teams.get(team)?.competition,
	);
	if (!league) return false;
	const finals = new Set(
		splitsOf(league).map(([, stages]) => stages.at(-1)?.id),
	);
	let played = false;
	for (const { competition, stage, teams } of season.records.values()) {
		if (!teams.includes(team)) continue;
		if (competition !== league.id || finals.has(stage)) return false;
		played = true;
	}
	return played;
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
	const components = decision.components.map((component) => {
		if (component.factor === "loyalty") return { ...component, points: ties };
		if (component.factor === "ambition" && rules.ignoreAmbitionLoss)
			return { ...component, points: max(0, component.points) };
		return component;
	});
	const utility = components.reduce((sum, part) => sum + part.points, 0);
	const extra = missedSeason ? rules.missedSeasonPoints : 0;
	return {
		wantsOut: utility < decision.threshold + extra,
		components,
		fairSalary: situation.fairSalary,
	};
}

/** Longest contract that could have prompted the request before a renewal. */
export function latestRequestedEnd(player: MarketPlayer, year: number) {
	return rulesFor(player.personality).earlyWagePercent === null
		? year
		: year + 1;
}

export function wantsRenewal(
	personality: PlayerPersonality,
	years: number,
	salary: number,
	fairSalary: number,
) {
	const percent = rulesFor(personality).earlyWagePercent;
	return (
		years <= 1 ||
		(years === 2 && percent !== null && fairSalary * 100 > salary * percent)
	);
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
	return kind && { kind, components: view.components };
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
		({ player, kind }): PlayerRequest => ({
			player,
			kind,
			window,
			until,
			status: "open",
		}),
	);
	return {
		career: withMarket(career, { requests: [...requests, ...added] }),
		facts: asking.map(({ player, kind, components }) => ({
			type: "player.requested",
			player,
			kind,
			until,
			components,
		})),
	};
}
