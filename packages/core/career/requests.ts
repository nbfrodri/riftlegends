import type { PlayerContract, PlayerRequest } from "@rift-legends/contracts";
import type { RunningSeason } from "../competition/handlers";
import type { CommandHandler, Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career, CareerState } from "./career";
import { inMarket } from "./market-commands";
import { inTurn, type MarketStep } from "./market-deals";
import {
	contractOf,
	everyone,
	type MarketState,
	playerIn,
} from "./market-people";
import { isUsers } from "./negotiation";
import {
	ask,
	benchedIn,
	isMine,
	isStarter,
	windowOf,
	withMarket,
} from "./request-wishes";
import { dayOf } from "./waiting";

// What the players of the user's club ask for (plan 17, R1 to R4; #1618): to
// renew, to play more or to leave. They ask as a window of their league opens
// and, denied a move they wanted (N4), at once.

/** Later than any day of a season. */
const SEASON_OVER = Number.MAX_SAFE_INTEGER;

type PlayerId = PlayerContract["player"];

// How a request ends.

const resolved = (
	{ player, kind }: PlayerRequest,
	answer: "accept" | "reject" | "expired" | "withdrawn",
): Emitted => ({ type: "player.requestResolved", player, kind, answer });

/** Ends `request`; `treated` is what it adds to how his club treats him. */
function close(
	career: Career,
	request: PlayerRequest,
	status: "met" | "refused",
	treated: 1 | -1,
): Career {
	const { requests, treatment } = career.market;
	const { player } = request;
	return withMarket(career, {
		requests: requests.map((other) =>
			other === request ? { ...request, status } : other,
		),
		treatment: { ...treatment, [player]: (treatment[player] ?? 0) + treated },
	});
}

function meet(career: Career, request: PlayerRequest): MarketStep {
	return {
		career: close(career, request, "met", 1),
		facts: [resolved(request, "accept")],
	};
}

/** Denied, he is less attached to his club; if he wanted to leave, unsettled. */
function refuse(
	career: Career,
	request: PlayerRequest,
	answer: "reject" | "expired",
): MarketStep {
	const next = close(career, request, "refused", -1);
	const { unsettled } = next.market;
	const { player, kind } = request;
	const upset = kind === "leave" && !unsettled.includes(player);
	return {
		career: upset
			? withMarket(next, { unsettled: [...unsettled, player] })
			: next,
		facts: [resolved(request, answer)],
	};
}

/** Nobody has to answer any more: he left the club, or signed to stay. */
const withdraw = (career: Career, request: PlayerRequest): MarketStep => ({
	career: withMarket(career, {
		requests: career.market.requests.filter((other) => other !== request),
	}),
	facts: [resolved(request, "withdrawn")],
});

/** What has become of an open request on the day of `state`. */
function settle(
	state: MarketState,
	request: PlayerRequest,
	renewed: ReadonlySet<string>,
): MarketStep {
	const { career, season, day } = state;
	const { kind, until } = request;
	const player = playerIn(state, request.player);
	if (!player || !isMine(career, player)) return withdraw(career, request);
	const { untilSeason = 0 } = contractOf(state, player.id) ?? {};
	if (kind === "renew" && untilSeason > season.year)
		return meet(career, request);
	if (kind === "minutes" && isStarter(state, player))
		return meet(career, request);
	if (kind === "leave" && renewed.has(player.id))
		return withdraw(career, request);
	return until < day
		? refuse(career, request, "expired")
		: { career, facts: [] };
}

/** Whoever signed a new contract with the user's club since `before`. */
function renewedSince(before: Career, career: Career): ReadonlySet<string> {
	if (before.contracts === career.contracts) return new Set();
	const known = new Set(before.contracts);
	return new Set(
		career.contracts
			.filter((contract) => !known.has(contract))
			.flatMap((contract) => ("player" in contract ? [contract.player] : [])),
	);
}

/** Only the club's own are for sale, or remember how it treated them. */
function forgetOthers(
	state: MarketState,
	renewed: ReadonlySet<string>,
): Career {
	const { career } = state;
	const { listed, treatment } = career.market;
	const treated = Object.entries(treatment);
	if (!listed.length && !treated.length) return career;
	const mine = new Set<string>(
		everyone(state.season)
			.filter(({ team }) => isUsers(career, team))
			.map(({ id }) => id),
	);
	return withMarket(career, {
		listed: listed.filter((id) => mine.has(id) && !renewed.has(id)),
		treatment: Object.fromEntries(treated.filter(([id]) => mine.has(id))),
	});
}

function settleAll(state: MarketState, renewed: ReadonlySet<string>) {
	const settled = inTurn(
		state.career,
		state.career.market.requests.filter(({ status }) => status === "open"),
		(career, request) => settle({ ...state, career }, request, renewed),
	);
	return {
		career: forgetOthers({ ...state, career: settled.career }, renewed),
		facts: settled.facts,
	};
}

/** The requests nobody answered end with the season, and the rest go. */
export function closeRequests(
	career: Career,
	season: RunningSeason,
): MarketStep {
	const state = { career, season, day: SEASON_OVER };
	const settled = settleAll(state, new Set());
	return {
		career: withMarket(settled.career, { requests: [], askedWindow: 0 }),
		facts: settled.facts,
	};
}

/** What the players ask as the preseason opens, of the season that `closed`. */
export function askInPreseason(
	career: Career,
	closed: RunningSeason,
): MarketStep {
	const { season } = career.season;
	if (!season) return { career, facts: [] };
	const state = { career, season, day: dayOf(career.season) };
	const benched = benchedIn(closed, career.team, SEASON_OVER);
	return ask({ ...state, career: forgetOthers(state, new Set()) }, { benched });
}

/** The requests after a command took the career from `before` to `career`. */
export function followRequests(before: Career, career: Career): MarketStep {
	const { season, dayLog } = career.season;
	const moved = before.team !== career.team || before.sacked !== career.sacked;
	// Half a day changes nothing yet, unless the user leaves or joins a club.
	if (!season || (dayLog && !moved)) return { career, facts: [] };
	const day = dayOf(career.season);
	const state = { career, season, day };
	const settled = settleAll(state, renewedSince(before, career));
	// The last window asked is in the state: a command can skip the day one
	// opens, or play it in parts. Those of a club joined later have passed.
	const { window, openDay } = windowOf(state);
	const { askedWindow } = settled.career.market;
	const opening =
		!moved && window > askedWindow
			? { benched: benchedIn(season, career.team, openDay) }
			: null;
	const next =
		window === askedWindow
			? settled.career
			: withMarket(settled.career, { askedWindow: window });
	const asked = ask({ ...state, career: next }, opening);
	return { career: asked.career, facts: [...settled.facts, ...asked.facts] };
}

/** A command after which the requests are looked at again, in its own block. */
export const withRequests =
	<P>(
		handler: CommandHandler<CareerState, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) => {
		const outcome = handler(state, payload);
		if (!outcome.ok || !state.career || !outcome.state.career) return outcome;
		if (!state.setup.userAnswersPlayers) return outcome;
		const { career, facts } = followRequests(
			state.career,
			outcome.state.career,
		);
		return {
			ok: true,
			state: { ...outcome.state, career },
			facts: [...outcome.facts, ...facts],
		};
	};

/** The user's `market.answerRequest`. */
export const answerRequest = inMarket(
	(
		{ career },
		{ player, answer }: { player: PlayerId; answer: "accept" | "reject" },
	) => {
		const request = career.market.requests.find(
			(other) => other.player === player && other.status === "open",
		);
		if (!request) return reject("wrong-action");
		if (answer === "reject")
			return { ok: true, ...refuse(career, request, answer) };
		if (request.kind !== "leave") return reject("wrong-action");
		const met = meet(career, request);
		const { listed } = met.career.market;
		return {
			ok: true,
			career: withMarket(met.career, { listed: [...listed, player] }),
			facts: [...met.facts, { type: "market.listed", player, listed: true }],
		};
	},
);
