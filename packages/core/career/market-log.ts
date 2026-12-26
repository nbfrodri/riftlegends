import {
	type ClubDecision,
	careerFacts,
	type MarketClosed,
	type MarketMoves,
	marketFacts,
} from "@rift-legends/contracts";
import { NEEDS } from "../club-ai/signing";
import { min } from "../math/int";
import type { Fact } from "../server/dispatcher";
import type { CareerState } from "./career";
import { clubMarket, viewedMarket } from "./market-appraisal";
import { lastWindow, seasonWindows, windowsOf } from "./market-calendar";
import { marketNegotiations, nextClosing } from "./market-negotiations";
import type { MarketState } from "./market-people";
import { offerIdOf } from "./negotiation";
import { weekOf } from "./ranking-projection";

// What the market of this window has left behind (plan 17, G1 and V1; #1887,
// #1888): the user's negotiations that are over and the moves of every club.
// The state forgets both, so they are read from the facts since the window
// opened, which the host takes from the career's file.

/** The only facts it is read from. */
export const MARKET_LOG_FACTS = [
	"season.created",
	"market.offerMade",
	"market.offerAnswered",
	"market.transferred",
	"contract.expired",
	"contract.released",
	"staff.signed",
] as const;

type MarketFact = ReturnType<typeof marketFacts.schema.parse>;
type FactOf<T extends MarketFact["type"]> = Extract<MarketFact, { type: T }>;
type Made = FactOf<"market.offerMade">;
type Answered = FactOf<"market.offerAnswered">;

/** Someone who joins a club, as a player or as staff. */
interface Signing {
	readonly person: string;
	readonly to: string;
	readonly day?: number;
	readonly position: number;
}

/** An offer in its last round, with every answer of the window. */
interface Talk {
	readonly made: Made;
	readonly answers: readonly Answered[];
}

/** The last window of each league to open by today. */
function currentWindows({ season, day }: MarketState) {
	const all = seasonWindows(season);
	return [...new Set(all.map(({ league }) => league))].flatMap((league) => {
		const own = all.filter((window) => window.league === league);
		const window = own[lastWindow(own, day)];
		return window ? [window] : [];
	});
}

/** From which week of which year `marketClosed` and `marketMoves` need facts. */
export function marketLogStart(state: CareerState) {
	const market = viewedMarket(state);
	if (!market) return null;
	const { year } = market.season;
	const days = currentWindows(market).map(({ openDay }) => openDay);
	return { year, week: weekOf(year, days.reduce(min, 0)) };
}

/** The facts of the season in play, without those this build cannot read. */
function readLog(rows: readonly Fact[]) {
	const [start] = rows
		.filter(({ type }) => type === "season.created")
		.slice(-1);
	const own = rows.filter(({ position }) => position > (start?.position ?? -1));
	const facts = own.flatMap(
		(row) => marketFacts.schema.safeParse(row).data ?? [],
	);
	const signings = own.flatMap((row): Signing[] => {
		const { data } = careerFacts.schema.safeParse(row);
		return data?.type === "staff.signed" ? [data] : [];
	});
	return { facts, signings };
}

function talksOf(facts: readonly MarketFact[]) {
	const talks = new Map<string, Talk>();
	for (const fact of facts) {
		if (fact.type === "market.offerMade") {
			const { answers = [] } = talks.get(fact.offerId) ?? {};
			talks.set(fact.offerId, { made: fact, answers });
		} else if (fact.type === "market.offerAnswered") {
			const talk = talks.get(fact.offerId);
			if (talk)
				talks.set(fact.offerId, {
					...talk,
					answers: [...talk.answers, fact],
				});
		}
	}
	return [...talks.values()];
}

const signingsOf = (facts: readonly MarketFact[]) =>
	facts.flatMap((fact): Signing[] =>
		fact.type === "market.transferred" && fact.to !== null
			? [{ ...fact, person: fact.player, to: fact.to }]
			: [],
	);

/** What a club, or the person, said last; an offer that lapses says nothing. */
function lastWord(answers: readonly Answered[], isClub: boolean) {
	const words = answers.flatMap(({ by, answer }) =>
		(by === "club") !== isClub || answer === "expired" || answer === "withdrawn"
			? []
			: [answer],
	);
	return words.at(-1) ?? null;
}

const personOf = ({ player, staff }: Made) => player ?? staff ?? "";

function outcomeOf(
	{ made, answers }: Talk,
	signings: readonly Signing[],
): MarketClosed[number]["outcome"] {
	const last = answers.at(-1);
	const signed =
		made.kind === "renew"
			? last?.answer === "accept"
			: signings.some(
					({ person, to, position }) =>
						person === personOf(made) &&
						to === made.from &&
						position > made.position,
				);
	if (signed) return "signed";
	if (last?.answer === "withdrawn") return "withdrawn";
	return last?.answer === "reject" ? "refused" : "expired";
}

/** The day it was over: that of its last fact, or when the window closed. */
function endOf(
	state: MarketState,
	{ made, answers }: Talk,
	outcome: MarketClosed[number]["outcome"],
) {
	const last = answers.at(-1);
	const day = last?.day ?? null;
	if (day === null || outcome !== "expired" || last?.answer === "expired")
		return day;
	const windows = seasonWindows(state.season);
	const both = [made.from, made.to].flatMap((club) =>
		windowsOf(windows, state.season, club),
	);
	const closing = nextClosing(both, day);
	return closing !== null && closing <= state.day ? closing : day;
}

function closedRows(
	state: MarketState,
	talk: Talk,
	signings: readonly Signing[],
): MarketClosed {
	const { made, answers } = talk;
	const { offerId, from, to, kind, fee, salary, years } = made;
	const outcome = outcomeOf(talk, signings);
	const day = endOf(state, talk, outcome);
	const club = lastWord(answers, true);
	const chosen = signings.find(
		(signing) =>
			signing.person === personOf(made) &&
			signing.to !== from &&
			signing.day === day,
	);
	const row = {
		offerId,
		from,
		to,
		kind,
		fee,
		salary,
		years,
		outcome,
		club,
		// Whoever's club says no is not asked, whatever he said of less.
		person:
			from === state.career.team && club !== null && club !== "accept"
				? null
				: lastWord(answers, false),
		ask:
			answers.filter(({ answer }) => answer !== "expired").at(-1)?.ask ?? null,
		chose: chosen?.to ?? null,
		day,
	};
	const { player, staff, post } = made;
	if (player !== undefined) return [{ ...row, player }];
	return staff !== undefined && post ? [{ ...row, staff, post }] : [];
}

/** The newest first; what happened later in a day, before. */
const byNewest = (
	a: { readonly day?: number | null | undefined },
	b: { readonly day?: number | null | undefined },
) => (b.day ?? 0) - (a.day ?? 0);

/** `market.closed` (G1): the user's negotiations that are over. */
export function marketClosed(
	career: CareerState,
	rows: readonly Fact[],
): MarketClosed | null {
	const state = clubMarket(career);
	if (!state) return null;
	const { team } = state.career;
	const { facts, signings } = readLog(rows);
	const joined = [...signingsOf(facts), ...signings];
	const goesOn = new Set(
		(marketNegotiations(career) ?? []).flatMap(({ offerId, status }) =>
			status === "your-turn" || status === "waiting" ? [offerId] : [],
		),
	);
	const windows = seasonWindows(state.season);
	const isCurrent = ({ offerId, from, ...made }: Made) => {
		const own = windowsOf(windows, state.season, from);
		const window = lastWindow(own, state.day);
		const { year } = state.season;
		return (
			offerId ===
			offerIdOf(year, window, from, personOf({ offerId, from, ...made }))
		);
	};
	return talksOf(facts)
		.filter(
			({ made }) =>
				(made.from === team || made.to === team) &&
				!goesOn.has(made.offerId) &&
				isCurrent(made),
		)
		.reverse()
		.flatMap((talk) => closedRows(state, talk, joined))
		.sort(byNewest);
}

type Reason = MarketMoves["moves"][number]["reason"];

const GROUNDS = [
	["need", "upgrade"],
	["level", "upgrade"],
	["potential", "potential"],
	["experience", "experience"],
	["forSale", "forSale"],
] as const;

/** The one thing that says best why a club wanted him. */
function groundOf({ points }: ClubDecision): Reason["kind"] {
	if ((points.need ?? 0) >= NEEDS.vacancy || points.lastResort)
		return "vacancy";
	const grounds = GROUNDS.map(([factor, kind]) => ({
		kind,
		points: points[factor] ?? 0,
	}));
	const [first] = grounds.sort((a, b) => b.points - a.points);
	return first && first.points > 0 ? first.kind : "unknown";
}

function reasonOf(user: string | null, offer: Made | undefined): Reason {
	const plain = (kind: Reason["kind"]) => ({ kind, profile: null });
	if (!offer) return plain("unknown");
	if (offer.from === user) return plain("yours");
	if (offer.kind === "buyout") return plain("clause");
	const { decision } = offer;
	if (!decision) return plain("unknown");
	const { profile } = decision;
	const tips = profile && profile.points > 0 && profile.profile !== "steady";
	return { kind: groundOf(decision), profile: tips ? profile.profile : null };
}

/** `market.moves` (V1): who has joined and left each club. */
export function marketMoves(
	career: CareerState,
	rows: readonly Fact[],
): MarketMoves | null {
	const state = viewedMarket(career);
	if (!state) return null;
	const { graph } = state.season;
	const { facts } = readLog(rows);
	const leagues = currentWindows(state).map(({ league, openDay }) => ({
		league,
		since: openDay,
	}));
	const since = new Map(leagues.map((own) => [own.league, own.since]));
	const offers = new Map<string, Made>();
	const moves = facts.flatMap((fact): MarketMoves["moves"] => {
		if (fact.type === "market.offerMade" && fact.player !== undefined)
			offers.set(JSON.stringify([fact.from, fact.player]), fact);
		if (fact.type === "market.transferred") {
			const { player, from, to, fee, day = null } = fact;
			const offer = offers.get(JSON.stringify([to, player]));
			const reason = reasonOf(state.career.team, offer);
			return [{ player, from, to, fee, day, reason }];
		}
		if (fact.type !== "contract.expired" && fact.type !== "contract.released")
			return [];
		const { player, team: from, day = null } = fact;
		if (player === undefined) return [];
		const kind = fact.type === "contract.expired" ? "expired" : "released";
		const reason = { kind, profile: null } as const;
		return [
			{ player, from, to: null, fee: 0, day, reason },
		] as MarketMoves["moves"];
	});
	const isCurrent = ({ from, to, day }: MarketMoves["moves"][number]) =>
		[from, to].some((club) => {
			const league = club && graph.teams.get(club)?.competition;
			const start = league ? since.get(league) : undefined;
			return start !== undefined && (day ?? start) >= start;
		});
	return {
		year: state.season.year,
		leagues,
		moves: moves.filter(isCurrent).reverse().sort(byNewest),
	};
}
