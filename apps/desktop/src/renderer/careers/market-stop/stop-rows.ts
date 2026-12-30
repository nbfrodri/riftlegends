import type {
	MailMessage,
	MarketSearches,
	SeasonStop,
	WaitingMail,
} from "@rift-legends/contracts";
import { listId } from "../../market/searches/search-text";
import type { TalkLine } from "../../market/talks-view";

// What each stop of the market is about, among the negotiations of the user's
// club and what its players ask for (plan 17, P8 and P9).

type Kind = SeasonStop["kind"];

export interface AskedOf {
	readonly player: string;
	readonly asks: Extract<MailMessage, { kind: "requests" }>["asks"];
}

export interface StopRows {
	/** Offers that lapse today if the user does not answer. */
	readonly due: readonly TalkLine[];
	/** Requests that lapse today. */
	readonly requests: readonly AskedOf[];
	/** What others answer today, on the last day. */
	readonly waiting: readonly TalkLine[];
	/** Offers received and answers that are new, and lapse later or never. */
	readonly fresh: readonly TalkLine[];
}

/** The lists that the day brings (plan 58, E5). */
export function searchesOf(
	news: readonly SeasonStop[],
	searches: MarketSearches | null | undefined,
) {
	const back = new Set(
		news.flatMap(({ kind, id }) => (kind === "search" ? [id] : [])),
	);
	return (searches?.lists ?? []).filter((list) => back.has(listId(list)));
}

/** The offer that a stop is about: its id also says the round. */
const offerOf = ({ id }: SeasonStop) => id.slice(0, id.lastIndexOf("/"));

export function stopRows(
	news: readonly SeasonStop[],
	talks: readonly TalkLine[],
	mail: WaitingMail,
): StopRows {
	const of = (...kinds: readonly Kind[]) =>
		news.filter(({ kind }) => kinds.includes(kind));
	const dueOffers = new Set(of("due").map(offerOf));
	const newOffers = new Set(of("offer", "answer").map(offerOf));
	const askers = new Set(of("due").map(({ id }) => id));
	const isLastDay = of("lastDay").length > 0;
	const due: TalkLine[] = [];
	const waiting: TalkLine[] = [];
	const fresh: TalkLine[] = [];
	for (const line of talks) {
		const { talk, group } = line;
		if (dueOffers.has(talk.offerId)) due.push(line);
		else if (isLastDay && group === "waiting" && talk.day !== null)
			waiting.push(line);
		else if (newOffers.has(talk.offerId)) fresh.push(line);
	}
	const requests = mail.flatMap((message) =>
		message.kind === "requests"
			? message.players
					.filter((player) => askers.has(player))
					.map((player) => ({ player, asks: message.asks }))
			: [],
	);
	return { due, waiting, fresh, requests };
}
