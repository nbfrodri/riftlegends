import { type StoredSetting, storedSetting } from "../settings/stored-setting";

// What the user has already seen of each career, by its id, kept with the
// settings of the app (plan 56, §3): it does not change the game, and without
// it nothing is new. The news and the mail are read apart, so each has its own.

type Marks<T> = Readonly<Record<string, T>>;
export type SeenMarks<T> = StoredSetting<Marks<T>>;

/** One mark per career, by its id, under `key` in the app's settings. */
export const seenMarks = <T>(
	key: string,
	isMark: (value: unknown) => value is T,
): SeenMarks<T> => {
	const isMarks = (value: unknown): value is Marks<T> =>
		typeof value === "object" &&
		value !== null &&
		Object.values(value).every(isMark);
	return storedSetting<Marks<T>>(
		key,
		(value) => (isMarks(value) ? value : null),
		{},
	);
};

/** The last week of news read, which takes its notice away from Inicio. */
export const seenNews = seenMarks(
	"riftlegends.news.seen",
	(week): week is string => typeof week === "string",
);

/** How many facts the career had when its mail was last opened (G6). */
export const seenMail = seenMarks(
	"riftlegends.mail.seen",
	(facts): facts is number => Number.isSafeInteger(facts) && Number(facts) >= 0,
);

/**
 * A copy put back has fewer facts than its career had: what it tells from
 * there on is new, so the mark goes back to `position`, where it opens (G6).
 */
export function trimSeenMail(career: string, position: number) {
	const marks = seenMail.get();
	const mark = marks[career];
	if (mark !== undefined && mark > position)
		seenMail.set({ ...marks, [career]: position });
}
