import type { ClubDecision, ManagerProfile } from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import { awaitsAnswer } from "./market-budget";
import type { MarketStep } from "./market-deals";
import type { Day } from "./market-shortlist";

/**
 * Names `profile` in the facts that `matches` picks only where it decided: not
 * if a neutral manager would do the same, and also if it adds nothing to who
 * was chosen, as it can have ruled out someone else.
 */
function tellStyle(
	{ career, facts }: MarketStep,
	profile: ManagerProfile,
	matches: (fact: Emitted) => boolean,
	anyway: ReadonlySet<unknown>,
): MarketStep {
	return {
		career,
		facts: facts.map((fact) => {
			const decision = fact.decision as ClubDecision | undefined;
			if (!decision || !matches(fact)) return fact;
			const { points, profile: own = { profile, points: 0 } } = decision;
			const isNamed = profile !== "steady" && !anyway.has(fact.player);
			return {
				...fact,
				decision: { points, ...(isNamed && { profile: own }) },
			};
		}),
	};
}

/** Which releases would a neutral manager have made too? */
export function toldAgainst(
	step: MarketStep,
	neutral: MarketStep | null,
	profile: ManagerProfile,
) {
	const isRelease = ({ type }: Emitted) => type === "contract.released";
	const anyway = new Set(
		neutral?.facts.filter(isRelease).map(({ player }) => player),
	);
	return tellStyle(step, profile, isRelease, anyway);
}

/** A free agent or the user's player can answer after this turn. */
function chosenBy({ career, facts }: MarketStep, club: string) {
	const chosen = new Set<unknown>();
	for (const fact of facts)
		if (fact.type === "market.transferred" && fact.to === club)
			chosen.add(fact.player);
	for (const offer of career.market.negotiations)
		if ("player" in offer && offer.from === club && awaitsAnswer(offer))
			chosen.add(offer.player);
	return chosen;
}

type Turn = (career: Career, day: Day, club: string) => MarketStep;

/** Compare the whole turn from just after the preceding club, including all
 * gaps and negotiations. Only the real turn may change the shared day. */
export function clubTurn(start: Career, day: Day, club: string, play: Turn) {
	const actual = play(start, day, club);
	const offered = (fact: Emitted) =>
		fact.type === "market.offerMade" &&
		fact.from === club &&
		fact.player !== undefined;
	const manager = start.managers.find(({ team }) => team === club);
	if (!manager || manager.profile === "steady" || !actual.facts.some(offered))
		return actual;
	const managers = start.managers.map((own) =>
		own === manager ? { ...own, profile: "steady" as const } : own,
	);
	const neutral = play(
		{ ...start, managers },
		{ ...day, values: new Map(day.values) },
		club,
	);
	return tellStyle(actual, manager.profile, offered, chosenBy(neutral, club));
}
