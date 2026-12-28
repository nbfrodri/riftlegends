import type { NewsWeekRef } from "@rift-legends/contracts";
import { useCallback } from "react";
import { seenNews } from "../seen-marks";
import { useSeenMark } from "../use-seen-mark";

// The last week of news the user has read in each career (plan 22, U1): it
// takes the notice of that week away from Inicio, also after reopening.

const keyOf = ({ year, week }: NewsWeekRef) => `${year}-${week}`;

export function useSeenNews(session: number) {
	const { seen, mark } = useSeenMark(seenNews, session);
	const markSeen = useCallback(
		(week: NewsWeekRef) => mark(keyOf(week)),
		[mark],
	);
	return { isSeen: (week: NewsWeekRef) => seen === keyOf(week), markSeen };
}
