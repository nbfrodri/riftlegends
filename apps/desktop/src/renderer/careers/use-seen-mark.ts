import { useCallback, useSyncExternalStore } from "react";
import { useCareerSeason } from "./careers";
import type { SeenMarks } from "./seen-marks";

/** What of `marks` the career of `session` has, and how to change it. */
export function useSeenMark<T>(marks: SeenMarks<T>, session: number) {
	const career = useCareerSeason(session)?.career;
	const all = useSyncExternalStore(marks.subscribe, () => marks.get());
	const mark = useCallback(
		(seen: T) => {
			const before = marks.get();
			if (career === undefined || before[career] === seen) return;
			marks.set({ ...before, [career]: seen });
		},
		[marks, career],
	);
	return { seen: career === undefined ? undefined : all[career], mark };
}
