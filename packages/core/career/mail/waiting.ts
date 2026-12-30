import type {
	CareerOverview,
	MailMessage,
	MarketNegotiations,
	WaitingMail,
} from "@rift-legends/contracts";
import { min } from "../../math/int";
import type { Career, CareerState } from "../career";
import { dilemmaView } from "../dilemmas/answer";
import { isMail } from "../dilemmas/shape";
import { marketNegotiations } from "../market-negotiations";
import { lastDayOf } from "../offers";
import { openRequests } from "../overview";

// What waits for the manager's answer (plan 56, step 1; #2121): the career's
// home and the mail read this one list. It comes from the state alone, which
// already has every open matter, so it opens no facts.

type Row = MarketNegotiations[number];
type PlayerRow = Extract<Row, { player: unknown }>;
type Request = NonNullable<CareerOverview["requests"]>[number];

/** `items` in groups of the same key, each in its place of the first one. */
function grouped<T>(items: readonly T[], keyOf: (item: T) => string) {
	const groups = new Map<string, [T, ...T[]]>();
	for (const item of items) {
		const group = groups.get(keyOf(item));
		if (group) group.push(item);
		else groups.set(keyOf(item), [item]);
	}
	return [...groups];
}

/** Every open offer for one of the user's players, told by the highest. */
function offersMessage(
	player: string,
	offers: readonly [PlayerRow, ...PlayerRow[]],
): MailMessage {
	const highest = offers.reduce((best, offer) =>
		offer.fee > best.fee ? offer : best,
	);
	const others = offers.filter((offer) => offer !== highest);
	const days = offers.flatMap(({ day }) => (day === null ? [] : [day]));
	return {
		kind: "offers",
		id: `offers-${player}`,
		day: days.length ? days.reduce(min) : null,
		player: highest.player,
		offers: [highest, ...others].map(({ offerId }) => offerId),
		club: highest.from,
		fee: highest.fee,
		clause: highest.kind === "buyout",
	};
}

/** What someone asks for to go on with an offer of the user's. */
function counterMessage({ asks, status, ...row }: Row): MailMessage[] {
	if (status !== "your-turn" || !asks) return [];
	const { offerId, to: club, day } = row;
	const message = {
		kind: "counter" as const,
		id: `counter-${offerId}`,
		day,
		offerId,
		club,
		...asks,
	};
	return "player" in row
		? [{ ...message, player: row.player }]
		: [{ ...message, staff: row.staff }];
}

function marketMessages(rows: MarketNegotiations, team: string) {
	const received = rows.filter(
		(row): row is PlayerRow =>
			"player" in row &&
			row.from !== team &&
			// Nobody can refuse a clause, but the user can let him go today.
			(row.status === "your-turn" || row.status === "waiting"),
	);
	return [
		...grouped(received, ({ player }) => player).map(([player, offers]) =>
			offersMessage(player, offers),
		),
		...rows.filter(({ from }) => from === team).flatMap(counterMessage),
	];
}

/** All have the same days to be answered: the same last day is the same start. */
const requestMessages = (requests: readonly Request[]) =>
	grouped(requests, ({ kind, until }) => `${kind}-${until}`).map(
		([key, [first, ...rest]]): MailMessage => ({
			kind: "requests",
			id: `requests-${key}`,
			day: first.until,
			asks: first.kind,
			players: [first, ...rest].map(({ player }) => player),
		}),
	);

/** The clubs that want the user, each on its own. */
function benchMessages({ offers, season }: Career): MailMessage[] {
	const teams = season.season?.graph.teams;
	return offers
		.filter(({ team }) => teams?.has(team))
		.map((offer) => ({
			kind: "bench",
			id: offer.offerId,
			day: lastDayOf(offer),
			offerId: offer.offerId,
			club: offer.team,
		}));
}

/** The decision they are asked for, unless it is answered in the news. */
function dilemmaMessage(state: CareerState): MailMessage[] {
	const open = dilemmaView(state);
	if (!open || !isMail(open.asker)) return [];
	const { id, day, situation, asker, text, about, figures } = open;
	return [
		{
			...{ kind: "dilemma", id, day, situation, asker, text, about },
			...(figures && { figures }),
		},
	];
}

const byDay = (a: MailMessage, b: MailMessage) => {
	if (a.day === b.day) return 0;
	if (a.day === null) return 1;
	return b.day === null ? -1 : a.day - b.day;
};

/**
 * The `career.waitingMail` query: one message per matter, the nearest day
 * first. The state does not say when each matter started: with the same day,
 * those of one system go as they came.
 */
export function waitingMail(state: CareerState): WaitingMail {
	const { career } = state;
	if (!career) return [];
	// A user without a club has no market, nor players who ask for anything.
	const negotiations = marketNegotiations(state);
	const ofClub = negotiations
		? [
				...marketMessages(negotiations, career.team),
				...requestMessages(openRequests(career)),
			]
		: [];
	return [...ofClub, ...benchMessages(career), ...dilemmaMessage(state)].sort(
		byDay,
	);
}
