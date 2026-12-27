import type { NewsWeekRef } from "@rift-legends/contracts";
import { useCallback, useSyncExternalStore } from "react";
import { storedSetting } from "../../settings/stored-setting";
import { useCareerSeason } from "../careers";

// The last week of news the user has read in each career (plan 22, U1): it
// takes the notice of that week away from Inicio, also after reopening.

type Seen = Readonly<Record<string, string>>;

const isSeen = (value: unknown): value is Seen =>
	typeof value === "object" &&
	value !== null &&
	Object.values(value).every((week) => typeof week === "string");

const seenWeeks = storedSetting<Seen>(
	"riftlegends.news.seen",
	(value) => (isSeen(value) ? value : null),
	{},
);

const keyOf = ({ year, week }: NewsWeekRef) => `${year}-${week}`;

export function useSeenNews(session: number) {
	const career = useCareerSeason(session)?.career;
	const seen = useSyncExternalStore(seenWeeks.subscribe, () => seenWeeks.get());
	const markSeen = useCallback(
		(week: NewsWeekRef) => {
			const read = seenWeeks.get();
			if (career === undefined || read[career] === keyOf(week)) return;
			seenWeeks.set({ ...read, [career]: keyOf(week) });
		},
		[career],
	);
	return {
		isSeen: (week: NewsWeekRef) =>
			career !== undefined && seen[career] === keyOf(week),
		markSeen,
	};
}
