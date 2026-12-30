import type { Fact } from "../../server/dispatcher";
import { byId } from "../awards";
import { askerOf } from "../dilemmas/catalogue";
import { isMail } from "../dilemmas/shape";
import { knownFact, type NewsFact } from "../news/read";
import { type FactOf, OfferThreads } from "./offer-threads";
import {
	byNewestMail,
	isOver,
	type MailContext,
	type MailThread,
	waits,
} from "./threads";

// Which facts are the manager's mail (plan 56, step 2; #2122), as a fold of
// them: the messages that are over, by the positions of their facts, and the
// threads of the season that may go on. A message has no text of its own.

/** The only facts it is folded from. */
export const MAIL_FACTS = [
	"season.created",
	// Most of the others have no day of their own (#1741).
	"career.dayReached",
	"competition.seriesRecorded",
	"market.offerMade",
	"market.offerAnswered",
	"market.transferred",
	"contract.renewed",
	"contract.released",
	"contract.expired",
	"player.requested",
	"player.requestResolved",
	"staff.signed",
	"career.offerReceived",
	"career.offerDeclined",
	"career.offerExpired",
	"career.offerAccepted",
	"career.sacked",
	"career.objectivesSet",
	"career.objectiveChanged",
	"career.objectiveResolved",
	"dilemma.opened",
	"dilemma.answered",
	"dilemma.settled",
	"search.started",
	"search.finished",
] as const;

class MailFold extends OfferThreads {
	private goals: number | null;
	private changed: Record<string, number>;

	constructor(context: MailContext) {
		super(context);
		this.goals = context.goals;
		this.changed = { ...context.changed };
	}

	context(): MailContext {
		const { team, year, day, goals, changed, moved } = this;
		return {
			...{ team, year, day, goals, changed, moved },
			threads: [...this.threads.values()],
		};
	}

	private requested({
		player,
		kind,
		until,
		position,
	}: FactOf<"player.requested">) {
		const key = `requests-${kind}-${until}`;
		const thread = this.waitingOn(key) ?? this.open("requests", key, position);
		this.put(thread, { of: player, facts: [position], turn: "user" }, true);
	}

	/** The club goes to someone else, with all it had to answer (G4). */
	private leaveClub(position: number) {
		for (const thread of [...this.threads.values()]) {
			if (thread.kind === "bench") continue;
			// Whoever it was for has gone, and nobody will read its list (N1).
			if (thread.kind === "search") {
				this.threads.delete(thread.id);
				continue;
			}
			if (thread.kind === "talks" && waits(thread)) this.drop(thread);
			else if (!isOver(thread))
				this.keep({
					...thread,
					position,
					year: this.year,
					day: this.day,
					matters: thread.matters.map((matter) =>
						matter.turn === "over"
							? matter
							: {
									...matter,
									facts: [...matter.facts.slice(0, 1), position],
									turn: "over",
								},
					),
				});
			this.threads.delete(thread.id);
		}
		this.goals = null;
		this.changed = {};
	}

	private openSeason(fact: Fact) {
		for (const thread of [...this.threads.values()]) {
			// Its own fact, right after, says that it ended with the season.
			if (thread.kind === "search") continue;
			if (thread.kind === "talks" && waits(thread)) this.drop(thread);
			// The facts of a season end the matters of the last one, not older.
			else if (thread.year < this.year && !isOver(thread))
				this.keep({
					...thread,
					matters: thread.matters.filter(({ turn }) => turn === "over"),
				});
			const now = this.threads.get(thread.id);
			if (now && isOver(now)) this.threads.delete(thread.id);
		}
		this.year = Number(fact.year);
		this.day = 0;
		this.moved = null;
		this.goals = null;
		this.changed = {};
		this.team = fact.humanTeam === undefined ? null : String(fact.humanTeam);
	}

	/** Whose contracts ended with the season before, all in one message. */
	private contractEnded({
		player,
		staff,
		position,
	}: FactOf<"contract.expired">) {
		const key = `ending-${this.year - 1}`;
		const person = player ?? staff;
		if (person === undefined) return;
		const thread =
			this.find((other) => other.key === key) ??
			this.open("ending", key, position);
		this.put(thread, { of: person, facts: [position], turn: "over" }, true);
	}

	private verdict({ objective, position }: FactOf<"career.objectiveResolved">) {
		if (this.goals === null) return;
		const changed = this.changed[objective];
		this.tell(
			"objective",
			`objective-${objective}`,
			[this.goals, ...(changed === undefined ? [] : [changed]), position],
			position,
		);
	}

	private step(fact: NewsFact) {
		const { position } = fact;
		switch (fact.type) {
			case "market.offerMade":
				return this.made(fact);
			case "market.offerAnswered":
				return this.answered(fact);
			case "market.transferred":
			case "contract.renewed":
			case "contract.released": {
				const person = fact.player;
				if (person !== undefined) this.moved = { person, day: this.day };
				return;
			}
			case "contract.expired":
				if (fact.team === this.team) this.contractEnded(fact);
				return;
			case "player.requested":
				return this.requested(fact);
			case "player.requestResolved":
				return this.end(
					({ key }) => key.startsWith(`requests-${fact.kind}-`),
					fact.player,
					position,
					() => fact.answer === "expired",
				);
			case "staff.signed":
				if (this.team === null || fact.from !== this.team) return;
				this.tell("poached", `poached-${fact.person}`, [position], position);
				return this.searchEnded(fact.person, position, this.day);
			case "search.started": {
				const { person, until } = fact;
				const matter = {
					of: person,
					facts: [position],
					turn: "other",
				} as const;
				return this.keep({
					...this.open("search", `search-${person}`, position),
					// Its list has no day of its own: it comes on this one.
					day: until,
					matters: [matter],
				});
			}
			case "search.finished": {
				const { found, person } = fact;
				if (!("closed" in found)) return this.searchEnded(person, position);
				return found.closed === "seasonEnded"
					? this.searchEnded(person, position, this.day)
					: this.searchEnded(person, null);
			}
			default:
				return this.boardStep(fact);
		}
	}

	/** What the user ended has no message (N1): then `position` is `null`. */
	private searchEnded(person: string, position: number | null, day?: number) {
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

	private boardStep(fact: NewsFact) {
		const { position } = fact;
		const isBench = ({ kind }: MailThread) => kind === "bench";
		switch (fact.type) {
			case "career.offerReceived": {
				const { offerId } = fact;
				const thread = this.open("bench", offerId, position);
				const matter = { of: offerId, facts: [position] };
				return this.put(thread, { ...matter, turn: "user" }, true);
			}
			case "career.offerDeclined":
				return this.end(isBench, fact.offerId, position, () => false);
			case "career.offerExpired":
				// Those of the day the user took another one are not news.
				return this.end(
					isBench,
					fact.offerId,
					position,
					({ team }) => this.team === null || team === this.team,
				);
			case "career.offerAccepted":
				this.end(isBench, fact.offerId, position, () => false);
				this.leaveClub(position);
				this.team = fact.to;
				return;
			case "career.sacked":
				this.leaveClub(position);
				this.team = null;
				return;
			case "career.objectivesSet":
				this.goals = position;
				this.changed = {};
				return;
			case "career.objectiveChanged":
				if (fact.team === this.team && fact.season === this.year)
					this.changed[fact.objective] = position;
				return;
			case "career.objectiveResolved":
				return this.verdict(fact);
			default:
				return this.dilemmaStep(fact);
		}
	}

	/** What an answer left pending has no message of its own (plan 56, G1). */
	private dilemmaStep(fact: NewsFact) {
		const { position } = fact;
		const isDilemma = ({ kind }: MailThread) => kind === "dilemma";
		switch (fact.type) {
			case "dilemma.opened": {
				const asker = askerOf(fact.situation);
				if (!asker || !isMail(asker)) return;
				const thread = this.open("dilemma", fact.id, position);
				const matter = { of: fact.id, facts: [position] };
				return this.put(thread, { ...matter, turn: "user" }, true);
			}
			case "dilemma.answered":
				return this.end(isDilemma, fact.id, position, () => false);
			case "dilemma.settled":
				return this.end(isDilemma, fact.id, position, () => true);
		}
	}

	apply(fact: Fact) {
		if (!MAIL_FACTS.some((type) => type === fact.type)) return;
		if (fact.type === "season.created") return this.openSeason(fact);
		if (typeof fact.day === "number") this.day = fact.day;
		// One of another version that cannot be read is skipped (G3).
		const known = knownFact(fact);
		if (known) this.step(known);
	}
}

const NO_MAIL: MailContext = {
	...{ team: null, year: 0, day: 0, goals: null, moved: null },
	...{ changed: {}, threads: [] },
};

/**
 * Goes on from `context` with `facts`: the messages that are over, the newest
 * last, and the ids of those saved before that go on again.
 */
export function foldMail(
	facts: readonly Fact[],
	context: MailContext | undefined,
) {
	const fold = new MailFold(context ?? NO_MAIL);
	for (const fact of facts) fold.apply(fact);
	return {
		context: fold.context(),
		rows: [...fold.rows.values()].sort(byNewestMail).reverse(),
		gone: [...fold.gone].sort(byId),
	};
}
