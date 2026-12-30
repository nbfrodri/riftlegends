import { type FactOf, OfferThreads } from "./offer-threads";

// The searches of the mail (plan 58, E4 and E5; #2118): each one is a message
// once whoever went is back, or cannot come back.

export class SearchThreads extends OfferThreads {
	protected searchStarted({
		person,
		until,
		position,
	}: FactOf<"search.started">) {
		this.keep({
			...this.open("search", `search-${person}`, position),
			// Its list has no day of its own: it comes on this one.
			day: until,
			matters: [{ of: person, facts: [position], turn: "other" }],
		});
	}

	protected searchFinished({
		found,
		person,
		position,
	}: FactOf<"search.finished">) {
		if (!("closed" in found)) return this.searchEnded(person, position);
		return found.closed === "seasonEnded"
			? this.searchEnded(person, position, this.day)
			: this.searchEnded(person, null);
	}

	/** What the user ended has no message (N1): then `position` is `null`. */
	protected searchEnded(person: string, position: number | null, day?: number) {
		const thread = this.find(({ key }) => key === `search-${person}`);
		const [matter] = thread?.matters ?? [];
		if (!thread || !matter) return;
		if (position !== null) {
			const facts = [...matter.facts, position];
			this.keep({
				...{ ...thread, position, news: position, year: this.year },
				day: day ?? thread.day,
				matters: [{ ...matter, facts, turn: "over" }],
			});
		}
		this.threads.delete(thread.id);
	}
}
