import type { Response } from "@rift-legends/contracts";
import type { Fact, Session } from "@rift-legends/core";
import { saveFailure } from "./failure";
import type { CareerStore, CommandRecord } from "./store";

/**
 * How a module serializes its state, and the game date it has reached. It
 * gets the state of the last save too, to write only its new series rows.
 */
export type Snapshot<S> = (
	state: S,
	previous?: S,
) => Pick<
	CommandRecord,
	"state" | "gameDate" | "reached" | "series" | "closedSeason" | "simVersion"
>;

type Handled<S> = { session: Session<S>; response: Response<Fact> };

/** The record of the command a session has just applied. */
export const recordOf = <S>(
	session: Session<S>,
	snapshot: Snapshot<S>,
	previous?: S,
): CommandRecord => {
	if (!session.last) throw new Error("The session has not applied a command");
	return {
		...snapshot(session.state, previous),
		position: session.position,
		last: session.last,
	};
};

/**
 * Runs a command with the pure dispatcher and saves what it applied before
 * answering. If the disk fails the write (plan 28, G2), or a read the command
 * asks the career's file for (#2017), it answers `save-failed` with the reason
 * and gives back the session it got, which is the one on disk, so the next
 * command tries again. Any other error throws, and the caller keeps that
 * session too.
 */
export const persistCommand = <S, C>(
	store: CareerStore,
	handle: (session: Session<S>, command: C) => Handled<S>,
	session: Session<S>,
	command: C,
	snapshot: Snapshot<S>,
): Handled<S> => {
	try {
		const handled = handle(session, command);
		// A rejected command or a retry leaves the position as it was.
		if (handled.session.position === session.position) return handled;
		store.save(recordOf(handled.session, snapshot, session.state));
		return handled;
	} catch (error) {
		const reason = saveFailure(error);
		if (!reason) throw error;
		return {
			session,
			response: {
				ok: false,
				error: { code: "save-failed", params: { reason } },
			},
		};
	}
};
