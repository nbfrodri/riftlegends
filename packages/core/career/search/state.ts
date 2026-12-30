import {
	type SavedSearches,
	SEARCH_HISTORY,
	type SearchFact,
	type StaffId,
} from "@rift-legends/contracts";
import type { Career } from "../career";
import type { MarketStep } from "../market-deals";

type Started = Omit<
	Extract<SearchFact, { type: "search.started" }>,
	"position"
>;
type Finished = Omit<
	Extract<SearchFact, { type: "search.finished" }>,
	"position"
>;

export const empty: SavedSearches = { running: [], lists: [] };

/** A report belongs to its order. Replaying a fact never reranks the players. */
export function foldSearch(
	{ running, lists }: SavedSearches = empty,
	fact: Started | Finished,
	year: number,
): SavedSearches {
	const { person } = fact;
	if (fact.type === "search.started") {
		const { need, day, until } = fact;
		return { running: [...running, { person, need, day, until }], lists };
	}
	const { found } = fact;
	const order = running.find((own) => own.person === person);
	return {
		running: running.filter((own) => own.person !== person),
		lists:
			order && !("closed" in found)
				? [{ ...order, year, found }, ...lists].slice(0, SEARCH_HISTORY)
				: lists,
	};
}

export function record(career: Career, fact: Started | Finished) {
	const year = career.season.season?.year ?? 0;
	const searches = foldSearch(career.searches, fact, year);
	return { career: { ...career, searches }, facts: [fact] };
}

type Closure = Extract<Finished["found"], { closed: string }>["closed"];

export function closeSearches(
	step: MarketStep,
	closed: Closure,
	ends: (person: StaffId) => boolean = () => true,
): MarketStep {
	if (!step.career.searches?.running.length) return step;
	let { career } = step;
	const facts = [...step.facts];
	for (const { person } of step.career.searches.running) {
		if (!ends(person)) continue;
		const next = record(career, {
			type: "search.finished",
			person,
			found: { closed },
		});
		career = next.career;
		facts.push(...next.facts);
	}
	return { career, facts };
}

/** The lists stay with the club they were made for, as who made them does. */
export function leaveSearches(step: MarketStep): MarketStep {
	const { career, facts } = closeSearches(step, "changedClub");
	return career.searches?.lists.length
		? { career: { ...career, searches: empty }, facts }
		: { career, facts };
}
