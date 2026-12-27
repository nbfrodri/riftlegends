import type { Fact } from "../../server/dispatcher";
import { byId } from "../awards";
import { knownFact, type NewsFact } from "../news/read";
import {
	byNewestMail,
	isOver,
	type MailContext,
	type MailThread,
	MailThreads,
	type Matter,
	waits,
} from "./threads";

// Which facts are the manager's mail (plan 56, step 2; #2122), as a fold of
// them: the messages that are over, by the positions of their facts, and the
// threads of the season that may go on. A message has no text of its own.

/** The only facts it is folded from. */
export const MAIL_FACTS = [
	"season.created",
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
] as const;

type FactOf<T extends NewsFact["type"]> = Extract<NewsFact, { type: T }>;
type Answer = FactOf<"market.offerAnswered">;
type Made = FactOf<"market.offerMade">;

class MailFold extends MailThreads {
	private goals: number | null;
	private changed: Record<string, number>;
	private moved: MailContext["moved"];

	constructor(context: MailContext) {
		super(context);
		this.goals = context.goals;
		this.moved = context.moved;
		this.changed = { ...context.changed };
	}

	context(): MailContext {
		const { team, year, day, goals, changed, moved } = this;
		return {
			...{ team, year, day, goals, changed, moved },
			threads: [...this.threads.values()],
		};
	}

	/** An offer for one of the user's: it joins the message open about him. */
	private receive({ offerId, player, position, kind }: Made) {
		const key = `offers-${player}`;
		const own = this.withOffer(offerId);
		if (own?.matter.stage === "decides") {
			// He asked for more once let go, and they pay it.
			const raised = { ...own.matter, facts: [position] };
			return this.put(own.thread, { ...raised, turn: "other" }, false);
		}
		const thread =
			this.find((other) => other.key === key && waits(other)) ??
			own?.thread ??
			this.open("offers", key, position);
		if (own && own.thread.id !== thread.id)
			this.keep({
				...own.thread,
				matters: own.thread.matters.filter(({ of }) => of !== offerId),
			});
		const matter = { of: offerId, facts: [position], stage: "says" as const };
		const clause = kind === "buyout";
		// A raise only comes at once, as the user asks for more.
		this.put(thread, { ...matter, turn: "user", clause }, !own);
	}

	private made(fact: Made) {
		const { offerId, from, to, player, position } = fact;
		if (from === this.team) {
			const thread =
				this.withOffer(offerId)?.thread ??
				this.open("talks", `counter-${offerId}`, position, false);
			const matter = { of: offerId, facts: [position] };
			this.put(thread, { ...matter, turn: "other" }, false);
		} else if (to !== null && to === this.team && player !== undefined)
			this.receive(fact);
	}

	private answered(fact: Answer) {
		const own = this.withOffer(fact.offerId);
		if (!own) return;
		if (own.thread.kind === "talks") this.answeredTalk(fact, own);
		else this.answeredOffer(fact, own);
	}

	/** What the club or the person says of an offer of the user's. */
	private answeredTalk(
		{ by, answer, position }: Answer,
		{ thread, matter }: { thread: MailThread; matter: Matter },
	) {
		const [made = position] = matter.facts;
		// Whoever was thinking about it answers another day (N1).
		const isLate = matter.last === "interested" && answer !== "withdrawn";
		const goesOn =
			answer === "interested" || (by === "club" && answer === "accept");
		const turn = answer === "counter" ? "user" : goesOn ? "other" : "over";
		this.put(
			{ ...thread, told: thread.told || isLate || turn === "user" },
			{ ...matter, facts: [made, position], turn, last: answer },
			isLate,
		);
	}

	/** What is said of an offer for one of the user's players. */
	private answeredOffer(
		{ by, answer, position }: Answer,
		{ thread, matter }: { thread: MailThread; matter: Matter },
	) {
		if (by === "player" && matter.stage === "says")
			return this.put(thread, { ...matter, stage: "answers" }, false);
		const [made = position] = matter.facts;
		const isLetGo = by === "player" || answer === "accept";
		const goesOn =
			by === "club" && (answer === "accept" || answer === "counter");
		// It lapses at once if the user sold, renewed or released him.
		const isLapse =
			answer === "expired" &&
			!(
				thread.key === `offers-${this.moved?.person}` &&
				this.moved?.day === this.day
			);
		this.put(
			thread,
			{
				...matter,
				facts: [made, position],
				turn: goesOn ? "other" : "over",
				stage: isLetGo ? "decides" : "answers",
			},
			isLapse || (by === "player" && matter.clause === true),
		);
	}

	private requested({
		player,
		kind,
		until,
		position,
	}: FactOf<"player.requested">) {
		const key = `requests-${kind}-${until}`;
		const thread =
			this.find((other) => other.key === key && waits(other)) ??
			this.open("requests", key, position);
		this.put(thread, { of: player, facts: [position], turn: "user" }, true);
	}

	/** The club goes to someone else, with all it had to answer (G4). */
	private leaveClub(position: number) {
		for (const thread of [...this.threads.values()]) {
			if (thread.kind === "bench") continue;
			if (!isOver(thread))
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

	/** No fact ends what somebody asked for and the user let be. */
	private openSeason(fact: Fact) {
		for (const thread of [...this.threads.values()]) {
			if (thread.kind === "talks" && waits(thread))
				this.keep({
					...thread,
					matters: thread.matters.map((own) => ({ ...own, turn: "over" })),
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
				if (this.team !== null && fact.from === this.team)
					this.tell("poached", `poached-${fact.person}`, [position], position);
				return;
			default:
				return this.boardStep(fact);
		}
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
