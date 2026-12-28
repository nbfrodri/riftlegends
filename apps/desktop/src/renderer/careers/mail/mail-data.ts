import {
	CONTRACT_VERSION,
	isNewMail,
	type KeptMail,
	type MailCursor,
} from "@rift-legends/contracts";
import { useEffect, useState } from "react";
import { useCoreQueries, useCoreQuery } from "../../core";
import { useWaitingMail } from "../offers";
import { seenMail } from "../seen-marks";
import { useSeenMark } from "../use-seen-mark";

const noFact = () => false;

const keptQuery = (sessionId: number, before?: MailCursor) =>
	({
		v: CONTRACT_VERSION,
		kind: "career.keptMail",
		sessionId,
		params: before ? { before } : {},
	}) as const;

/**
 * What the mail keeps, page after page. A new fact moves where each page
 * starts, so only the first one is left then.
 */
function useKeptMail(session: number) {
	const first = useCoreQuery(keptQuery(session), { affectedBy: noFact });
	const [older, setOlder] = useState<{
		readonly end: number;
		readonly cursors: readonly MailCursor[];
	}>({ end: 0, cursors: [] });
	const cursors = older.end === first.data?.end ? older.cursors : [];
	const pages = useCoreQueries(
		cursors.map((before) => keptQuery(session, before)),
	);
	const read = [first, ...pages].flatMap(({ data }): KeptMail[] =>
		data ? [data] : [],
	);
	const next = read.at(-1)?.next;
	const isLoading = read.length <= cursors.length;
	return {
		first: first.data,
		messages: read.flatMap(({ messages }) => messages),
		/** Absent in the last page. */
		more:
			next && first.data
				? () => {
						if (isLoading || !first.data) return;
						setOlder({ end: first.data.end, cursors: [...cursors, next] });
					}
				: undefined,
		error: [first, ...pages].find(({ error }) => error)?.error ?? null,
	};
}

/** The whole mail, and what of it is new since the section was last opened. */
export function useMail(session: number) {
	const waiting = useWaitingMail(session);
	const { first, messages, more, error } = useKeptMail(session);
	const { seen, mark } = useSeenMark(seenMail, session);
	// What was new on coming in stays so until the user leaves.
	const [before] = useState(seen);
	const end = first?.end;
	useEffect(() => {
		if (end !== undefined) mark(end);
	}, [end, mark]);
	return {
		waiting: waiting.data ?? [],
		kept: messages,
		more,
		isNew: (message: { id: string; news?: number | null }) =>
			isNewMail(
				{ news: message.news ?? first?.waiting[message.id] ?? null },
				before,
			),
		isReady: waiting.data !== undefined && first !== undefined,
		error: waiting.error ?? error,
	};
}
export type Mail = ReturnType<typeof useMail>;
