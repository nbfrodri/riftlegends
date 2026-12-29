import { careerFacts, marketFacts } from "@rift-legends/contracts";
import { min } from "../math/int";
import type { Fact } from "../server/dispatcher";
import type { CareerState } from "./career";
import { viewedMarket } from "./market-appraisal";
import { lastWindow, seasonWindows } from "./market-calendar";
import type { MarketState } from "./market-people";
import { weekOf } from "./weeks";

// What the market of this window has left behind (plan 17, G1 and V1; #1887,
// #1888). The state forgets it, so it is read from the facts since the window
// opened, which the host takes from the career's file.

/** The only facts it is read from. */
export const MARKET_LOG_FACTS = [
	"season.created",
	"market.offerMade",
	"market.offerAnswered",
	"market.transferred",
	"contract.renewed",
	"contract.expired",
	"contract.released",
	"staff.signed",
	"career.offerAccepted",
] as const;

export type MarketFact = ReturnType<typeof marketFacts.schema.parse>;
export type MarketFactOf<T extends MarketFact["type"]> = Extract<
	MarketFact,
	{ type: T }
>;
export type OfferMade = MarketFactOf<"market.offerMade">;

/** Someone who joins a club, as a player or as staff. */
export interface Signing {
	readonly person: string;
	readonly to: string;
	readonly day?: number;
	readonly position: number;
}

/** The last window of each league to open by today. */
export function currentWindows({ season, day }: MarketState) {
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
	return { year, week: weekOf(year, days.length ? days.reduce(min) : 0) };
}

/**
 * The facts of the season in play, without those this build cannot read.
 * `clubAt` is the user's club when a fact was told: `team` is today's.
 */
export function readLog(rows: readonly Fact[], team: string) {
	const [start] = rows
		.filter(({ type }) => type === "season.created")
		.slice(-1);
	const own = rows.filter(({ position }) => position > (start?.position ?? -1));
	const facts = own.flatMap(
		(row) => marketFacts.schema.safeParse(row).data ?? [],
	);
	const ofCareer = own.flatMap(
		(row) => careerFacts.schema.safeParse(row).data ?? [],
	);
	const signings = ofCareer.flatMap((fact): Signing[] =>
		fact.type === "staff.signed" ? [fact] : [],
	);
	const left = ofCareer.flatMap((fact) =>
		fact.type === "career.offerAccepted" ? [fact] : [],
	);
	const clubAt = (position: number) =>
		left.find((change) => change.position > position)?.from ?? team;
	return { facts, signings, clubAt };
}

/** The newest first; what happened later in a day, before. */
export const byNewest = (
	a: { readonly day?: number | null | undefined },
	b: { readonly day?: number | null | undefined },
) => (b.day ?? 0) - (a.day ?? 0);
