import type { CommandHandler } from "../server/dispatcher";
import type { Career, CareerSetup, CareerState } from "./career";
import type { MarketStep } from "./market-deals";

/** What follows in the career from a command that took it from `before`. */
type Follow = (before: Career, after: Career, setup: CareerSetup) => MarketStep;

/** Adds what `follow` tells to each command of a career, in its own block. */
export const following =
	(follow: Follow) =>
	<P>(
		handler: CommandHandler<CareerState, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) => {
		const outcome = handler(state, payload);
		if (!outcome.ok || !state.career || !outcome.state.career) return outcome;
		const { career, facts } = follow(
			state.career,
			outcome.state.career,
			state.setup,
		);
		return {
			ok: true,
			state: { ...outcome.state, career },
			facts: [...outcome.facts, ...facts],
		};
	};
