import type { careerCommands } from "@rift-legends/contracts";
import type { Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { CareerState } from "./career";
import type { MarketState } from "./market-people";
import { type MarketOutcome, sendOffer } from "./negotiation";
import { dayOf } from "./waiting";

// The market's commands of the user (plan 17; #1617).

type Command<K extends "market.offer"> = Extract<
	ReturnType<typeof careerCommands.schema.parse>,
	{ kind: K }
>["payload"];

/**
 * Runs a command of the market on the last day played. No roster changes while
 * a day, or a series of the user's, is half played.
 */
export const inMarket =
	<P>(run: (state: MarketState, payload: P) => MarketOutcome) =>
	(state: CareerState, payload: P): Outcome<CareerState> => {
		const session = state.career?.season;
		if (!state.career || !session?.season) return reject("wrong-action");
		if (session.season.pending || session.dayLog) return reject("wrong-action");
		const market = {
			career: state.career,
			season: session.season,
			day: dayOf(session),
		};
		const done = run(market, payload);
		if (!done.ok) return done;
		const { career, facts } = done;
		return { ok: true, state: { ...state, career }, facts: [...facts] };
	};

export const offerPlayer = inMarket((state, terms: Command<"market.offer">) =>
	sendOffer(state, { ...terms, from: state.career.team }),
);

/** Nothing waits for an answer yet: free agents and offers for the club next. */
export const withdrawOffer = inMarket(() => reject("wrong-action"));
export const answerOffer = inMarket(() => reject("wrong-action"));
