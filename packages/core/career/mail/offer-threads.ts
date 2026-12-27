import type { NewsFact } from "../news/read";
import {
	type MailContext,
	type MailThread,
	MailThreads,
	type Matter,
	waits,
} from "./threads";

// The offers of the mail (plan 56, step 2; #2122): those other clubs make for
// the user's players, and the user's own once they ask for more or take days.

export type FactOf<T extends NewsFact["type"]> = Extract<NewsFact, { type: T }>;
type Answer = FactOf<"market.offerAnswered">;
type Made = FactOf<"market.offerMade">;

export class OfferThreads extends MailThreads {
	protected moved: MailContext["moved"];

	constructor(context: MailContext) {
		super(context);
		this.moved = context.moved;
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

	protected made(fact: Made) {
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

	protected answered(fact: Answer) {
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
}
