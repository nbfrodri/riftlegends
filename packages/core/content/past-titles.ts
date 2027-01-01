import type { ContentSet } from "@rift-legends/contracts";
import {
	type PastTitle,
	realPastTitles,
} from "@rift-legends/contracts/real-past-titles";
import { titles } from "./real/past-titles.json";

let loaded: readonly PastTitle[] | undefined;

/**
 * Every title before a career of a set, oldest first (plan 27, R5). It is read
 * from the app and not from the career's copy, so the saved ones have it too.
 */
export function pastTitlesOf(set: ContentSet): readonly PastTitle[] {
	if (set === "fictional") return [];
	loaded ??= realPastTitles.shape.titles.parse(titles);
	return loaded;
}
