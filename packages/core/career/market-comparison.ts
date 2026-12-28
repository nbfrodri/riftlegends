import type { ClubDecision } from "@rift-legends/contracts";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";
import { awaitsAnswer } from "./market-budget";
import type { MarketStep } from "./market-deals";
import type { Day } from "./market-shortlist";

/** Keep the breakdown, omitting only the profile for choices made anyway. */
function omitProfile(
	{ career, facts }: MarketStep,
	matches: (fact: Emitted) => boolean,
): MarketStep {
	return {
		career,
		facts: facts.map((fact) => {
			const decision = fact.decision as ClubDecision | undefined;
			return decision?.profile && matches(fact)
				? { ...fact, decision: { points: decision.points } }
				: fact;
		}),
	};
}

/** Which releases would a neutral manager have made too? */
export function toldAgainst(step: MarketStep, neutral: MarketStep | null) {
	const isRelease = ({ type }: Emitted) => type === "contract.released";
	const anyway = new Set(
		neutral?.facts.filter(isRelease).map(({ player }) => player),
	);
	return omitProfile(
		step,
		(fact) => isRelease(fact) && anyway.has(fact.player),
	);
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
	const weighted = actual.facts.some(
		(fact) =>
			offered(fact) &&
			((fact.decision as ClubDecision | undefined)?.profile?.points ?? 0) !== 0,
	);
	if (!weighted) return actual;
	const manager = start.managers.find(({ team }) => team === club);
	if (!manager || manager.profile === "steady") return actual;
	const managers = start.managers.map((own) =>
		own === manager ? { ...own, profile: "steady" as const } : own,
	);
	const neutral = play(
		{ ...start, managers },
		{ ...day, values: new Map(day.values) },
		club,
	);
	const chosen = chosenBy(neutral, club);
	return omitProfile(
		actual,
		(fact) => offered(fact) && chosen.has(fact.player),
	);
}
