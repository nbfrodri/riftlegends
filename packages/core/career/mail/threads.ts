import type { MailCursor } from "@rift-legends/contracts";
import { max } from "../../math/int";
import { byId } from "../awards";

// The threads the manager's mail is folded into (plan 56, step 2; #2122): each
// one is a message, or will be, and has a row once nothing in it goes on.

export type MailKind =
	| "offers"
	| "talks"
	| "requests"
	| "bench"
	| "objective"
	| "poached"
	| "ending"
	| "dilemma"
	| "search";

/** A message that is over, as the store keeps it. */
export interface MailRow extends MailCursor {
	readonly kind: MailKind;
	/** The club the user managed. */
	readonly team: string | null;
	/** See `KeptMessage`. */
	readonly news: number | null;
	readonly year: number;
	readonly day: number;
	/** Of each matter, what opened it and, if any fact did, what closed it. */
	readonly facts: readonly (readonly number[])[];
}

/** One offer, request or verdict of a message. */
export interface Matter {
	/** Its offer, or who asks. */
	readonly of: string;
	readonly facts: readonly number[];
	/** Waits for the user, for someone else, or is over. */
	readonly turn: "user" | "other" | "over";
	/** The last answer, of an offer of the user's. */
	readonly last?: string | undefined;
	/** A clause: nobody asks the user, so what comes of it is news. */
	readonly clause?: boolean | undefined;
	/**
	 * Of an offer for one of the user's: he first `says` whether he would go,
	 * then his club `answers`, and only then he `decides`.
	 */
	readonly stage?: "says" | "answers" | "decides" | undefined;
}

export interface MailThread extends Omit<MailRow, "facts"> {
	/** Its id in `career.waitingMail`. */
	readonly key: string;
	readonly matters: readonly Matter[];
	/** Whether it is a message: a talk is one once they ask for more. */
	readonly told: boolean;
	/** Whether the store has its row. */
	readonly saved: boolean;
}

/** What the fold keeps between commands. */
export interface MailContext {
	readonly team: string | null;
	readonly year: number;
	readonly day: number;
	/** The facts that set the objectives, and what changed each since. */
	readonly goals: number | null;
	readonly changed: Readonly<Record<string, number>>;
	/** Who last signed or left, which ends the other offers for them. */
	readonly moved: { readonly person: string; readonly day: number } | null;
	readonly threads: readonly MailThread[];
}

export const isOver = ({ matters }: MailThread) =>
	matters.length > 0 && matters.every(({ turn }) => turn === "over");
export const waits = ({ matters }: MailThread) =>
	matters.some(({ turn }) => turn === "user");

/** The last of the messages first, as the pages go. */
export const byNewestMail = (a: MailCursor, b: MailCursor) =>
	b.position - a.position || byId(b.id, a.id);

export const rowOf = ({
	key: _key,
	told: _told,
	saved: _saved,
	matters,
	...row
}: MailThread): MailRow => ({
	...row,
	facts: matters.map(({ facts }) => facts),
});

/** The threads of a career and what their messages change in the store. */
export class MailThreads {
	protected team: string | null;
	protected year: number;
	protected day: number;
	protected threads: Map<string, MailThread>;
	readonly rows = new Map<string, MailRow>();
	readonly gone = new Set<string>();

	constructor({ team, year, day, threads }: MailContext) {
		this.team = team;
		this.year = year;
		this.day = day;
		this.threads = new Map(threads.map((thread) => [thread.id, thread]));
	}

	/** The thread as it is now, and its row once everything in it is over. */
	protected keep(thread: MailThread) {
		const over = thread.told && isOver(thread);
		if (over) {
			this.rows.set(thread.id, rowOf(thread));
			this.gone.delete(thread.id);
		} else if (thread.saved) {
			this.rows.delete(thread.id);
			this.gone.add(thread.id);
		}
		if (thread.matters.length)
			this.threads.set(thread.id, { ...thread, saved: over });
		else this.threads.delete(thread.id);
	}

	/** Puts `matter` in `thread`, in place of what it had of the same. */
	protected put(thread: MailThread, matter: Matter, isNews: boolean) {
		const position = matter.facts.at(-1) ?? thread.position;
		const has = thread.matters.some(({ of }) => of === matter.of);
		this.keep({
			...thread,
			position: max(thread.position, position),
			news: isNews ? position : thread.news,
			day: this.day,
			year: this.year,
			matters: has
				? thread.matters.map((own) => (own.of === matter.of ? matter : own))
				: [...thread.matters, matter],
		});
	}

	protected open(
		kind: MailKind,
		key: string,
		position: number,
		told = true,
	): MailThread {
		const { team, year, day } = this;
		return {
			...{ id: `${key}@${position}`, key, kind, team, year, day, position },
			...{ news: null, matters: [], told, saved: false },
		};
	}

	/** A message that nobody has to answer: it is over as it comes. */
	protected tell(
		kind: MailKind,
		key: string,
		facts: readonly number[],
		position: number,
	) {
		const thread = this.open(kind, key, position);
		this.put(thread, { of: key, facts, turn: "over" }, true);
		this.threads.delete(thread.id);
	}

	/** The newest one: an older one may wait for an end nobody could read. */
	protected find(is: (thread: MailThread) => boolean) {
		return [...this.threads.values()].reverse().find(is);
	}

	/** The message about `key` that still waits, of this season. */
	protected waitingOn(key: string) {
		return this.find(
			(thread) =>
				thread.key === key && thread.year === this.year && waits(thread),
		);
	}

	/**
	 * Nobody goes on with what they asked for. No fact tells when it could no
	 * longer be, so the message is the same whenever this is known.
	 */
	protected drop(thread: MailThread) {
		this.keep({
			...thread,
			matters: thread.matters.map((own) => ({ ...own, turn: "over" })),
		});
	}

	protected withOffer(offerId: string) {
		const thread = this.find(({ matters }) =>
			matters.some(({ of }) => of === offerId),
		);
		const matter = thread?.matters.find(({ of }) => of === offerId);
		return thread && matter ? { thread, matter } : undefined;
	}

	/** Ends the matter `of` of the last thread that is waiting for it. */
	protected end(
		is: (thread: MailThread) => boolean,
		of: string,
		position: number,
		isNews: (thread: MailThread) => boolean,
	) {
		const isOpen = (matter: Matter) =>
			matter.of === of && matter.turn === "user";
		const thread = this.find(
			(other) => is(other) && other.matters.some(isOpen),
		);
		const matter = thread?.matters.find(isOpen);
		if (!thread || !matter) return;
		const facts = [...matter.facts, position];
		this.put(thread, { ...matter, facts, turn: "over" }, isNews(thread));
		const now = this.threads.get(thread.id);
		// Only an offer can be made again.
		if (now && isOver(now)) this.threads.delete(thread.id);
	}
}
