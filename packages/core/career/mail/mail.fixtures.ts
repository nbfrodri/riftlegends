import {
	type KeptMail,
	keptMail as keptMailView,
	type MailCursor,
	type WaitingMail,
	waitingMail,
} from "@rift-legends/contracts";
import type { Fact } from "../career.fixtures";
import { type MarketGame, marketOf } from "../market.fixtures";
import { offerIdOf } from "../market-people";
import { projectFacts } from "../projections";
import { keptMail, type MailFile } from "./kept";
import { byNewestMail } from "./threads";

// Offers and requests put in a career, as its state keeps them (#2121).

/** What waits for the user, checked against its contract. */
export const mailOf = (game: MarketGame): WaitingMail =>
	waitingMail.parse(game.query("career.waitingMail", {}));

export interface OfferTerms {
	readonly from: string;
	readonly to: string | null;
	readonly player: string;
	readonly fee?: number;
	readonly kind?: string;
	readonly status?: string;
	readonly asks?: { readonly by: string; readonly amount: number };
}

/** An offer of the first window for a player; received unless it says so. */
export const madeOffer = (
	game: MarketGame,
	{ fee = 0, ...terms }: OfferTerms,
) => ({
	offerId: offerIdOf(
		marketOf(game).season.year,
		0,
		terms.from,
		terms.player as never,
	),
	kind: "transfer",
	round: 1,
	salary: 20_000,
	years: 2,
	season: marketOf(game).season.year,
	window: 0,
	status: "received",
	fee,
	...terms,
});

export const madeRequest = (terms: {
	readonly player: string;
	readonly kind?: string;
	readonly until?: number;
	readonly status?: string;
}) => ({ kind: "renew", window: 0, until: 27, status: "open", ...terms });

export const benchOffer = (team: string, expires: number) => ({
	offerId: `offer-2026-0-${team}`,
	team,
	expires,
	kind: "vacancy",
});

/** What the store keeps of a career that has told `facts` (#2122). */
export function mailFileOf(facts: readonly Fact[]) {
	const { context, rows } = projectFacts(null, facts as never);
	const read: number[] = [];
	const file: MailFile = {
		mailRows: (before, count) =>
			[...rows.mail]
				.reverse()
				.filter((row) => !before || byNewestMail(before, row) < 0)
				.slice(0, count),
		mailThreads: () => context?.mail?.threads ?? [],
		factsAt: (positions) => {
			read.push(...positions);
			const wanted = new Set(positions);
			return facts.filter(({ position }) =>
				wanted.has(position as number),
			) as never;
		},
		weekStart: (year, week) =>
			rows.weeks.find((row) => row.year === year && row.week >= week)?.position,
	};
	return { file, read };
}

/** A page of the mail to read, checked against its contract. */
export function keptOf(
	game: Pick<MarketGame, "session">,
	facts: readonly Fact[],
	before?: MailCursor,
): KeptMail {
	const { state, position } = game.session();
	return keptMailView.parse(
		keptMail(state, mailFileOf(facts).file, position, before),
	);
}
