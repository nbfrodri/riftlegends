import type { careerCommands } from "@rift-legends/contracts";
import type { SeasonSession } from "../competition/handlers";
import { projectSchedule } from "../competition/season-views";
import type { CommandHandler, Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { CareerState } from "./career";
import { answered, answeredBack } from "./market-answers";
import { onItsDay } from "./market-deals";
import { setListedFrom } from "./market-listing";
import type { MarketState } from "./market-people";
import { answerReceived } from "./market-received";
import { releaseFrom } from "./market-release";
import { playMarket } from "./market-rounds";
import { closedShort } from "./market-stops";
import { type MarketOutcome, sendOffer } from "./negotiation";
import { deliverSearches } from "./search/delivery";
import { nextDay } from "./season-days";
import { offerStaffFrom } from "./staff-market";
import { sackFrom } from "./staff-release";
import { dayOf } from "./waiting";

// The market's commands of the user (plan 17; #1617).

type Command<
	K extends
		| "market.offer"
		| "market.withdraw"
		| "market.answer"
		| "market.setListed"
		| "contract.release"
		| "staff.offer"
		| "staff.release"
		| "season.playDay",
> = Extract<
	ReturnType<typeof careerCommands.schema.parse>,
	{ kind: K }
>["payload"];

/** The log of a day closes before the user's series: the rest is still to play. */
export const midDay = (session: SeasonSession) =>
	session.season?.pending !== undefined ||
	session.dayLog !== undefined ||
	(session.season !== undefined &&
		projectSchedule(session.season).find(({ status }) => status !== "played")
			?.day === dayOf(session));

/**
 * The market on the last day played. No roster changes while a day, or a
 * series of the user's, is half played.
 */
export function marketNow({ career }: CareerState) {
	const session = career?.season;
	if (!career || !session?.season || midDay(session))
		return reject("wrong-action");
	const { season } = session;
	return { ok: true as const, career, season, day: dayOf(session) };
}

/** Runs a command of the market. */
export const inMarket =
	<P>(run: (state: MarketState, payload: P) => MarketOutcome) =>
	(state: CareerState, payload: P): Outcome<CareerState> => {
		const market = marketNow(state);
		if (!market.ok) return market;
		const done = run(market, payload);
		if (!done.ok) return done;
		const { career, facts } = onItsDay(done, market.day);
		return { ok: true, state: { ...state, career }, facts: [...facts] };
	};

export const offerPlayer = inMarket((state, terms: Command<"market.offer">) =>
	sendOffer(state, { ...terms, from: state.career.team }),
);

/** Takes back an offer a free agent is thinking about; its round is spent. */
export const withdrawOffer = inMarket(
	({ career }, { offerId }: Command<"market.withdraw">) => {
		const offer = career.market.negotiations.find(
			(other) => other.offerId === offerId,
		);
		if (offer?.status !== "interested" || offer.from !== career.team)
			return reject("wrong-action");
		return {
			ok: true,
			career: answeredBack(career, offer),
			facts: [answered(offer, "club", "withdrawn")],
		};
	},
);

export const listPlayer = inMarket(
	(state, terms: Command<"market.setListed">) =>
		setListedFrom(state, { ...terms, team: state.career.team }),
);

export const releasePlayer = inMarket(
	(state, { player }: Command<"contract.release">) =>
		releaseFrom(state, { player, team: state.career.team }),
);

export const offerStaff = inMarket((state, terms: Command<"staff.offer">) =>
	offerStaffFrom(state, { ...terms, from: state.career.team }),
);

export const releaseStaff = inMarket(
	(state, { staff }: Command<"staff.release">) =>
		sackFrom(state, { staff, team: state.career.team }),
);

export const answerOffer = inMarket<Command<"market.answer">>(answerReceived);

/** `season.playDay` once the market's days before it have passed (W4). */
export const afterMarket =
	(
		playDay: CommandHandler<CareerState, Command<"season.playDay">>,
	): CommandHandler<CareerState, Command<"season.playDay">> =>
	(state, payload) => {
		if (!state.career) return playDay(state, payload);
		const { day } = payload;
		const next = nextDay(state.career.season, state.career.searches);
		if (next !== undefined && next !== day)
			return reject("wrong-action", { expected: next });
		const { career, facts } = playMarket(state.career, day);
		const short = closedShort(state.career, career, day);
		if (short) return short;
		const delivered = deliverSearches(career, day);
		const played = playDay({ ...state, career: delivered.career }, payload);
		return played.ok
			? { ...played, facts: [...facts, ...delivered.facts, ...played.facts] }
			: played;
	};
