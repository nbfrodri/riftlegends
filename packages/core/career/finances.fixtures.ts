import type { Emitted } from "../server/dispatcher";

/** The `finance.*` facts of the season in play, as the store gives them. */
export function moneyOf(facts: readonly Emitted[]) {
	const start = facts.map(({ type }) => type).lastIndexOf("season.created");
	return facts
		.slice(start + 1)
		.filter(({ type }) => type.startsWith("finance."));
}
