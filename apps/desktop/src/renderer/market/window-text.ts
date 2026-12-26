import type { MarketOverview } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { competitionName } from "../competition/names";

const DAY_MS = 86_400_000;

/** «5 de marzo», of a day counted from the 1st of January of the season. */
export const dayText = (season: number, day: number, language: string) =>
	new Intl.DateTimeFormat(language, {
		day: "numeric",
		month: "long",
		timeZone: "UTC",
	}).format(new Date(Date.UTC(season, 0, 1 + day)));

/**
 * The market in two or three words and until when. `date` is the one of the
 * sidebar, the next day played: a window that opens or closes before it does so
 * on going on, and its own day would read as already past.
 */
export function windowText(
	{ window, lockedBy }: Pick<MarketOverview, "window" | "lockedBy">,
	{ season, date }: { season: number; date: string },
	t: Translate,
	language: string,
): { open: boolean; word: string; when: string | null } {
	if (lockedBy)
		return {
			open: false,
			word: t("market.window.locked"),
			when: t("market.window.lockedUntil", {
				event: competitionName(t, lockedBy),
			}),
		};
	const on = (day: number) => ({ date: dayText(season, day, language) });
	const today = (Date.parse(date) - Date.UTC(season, 0, 1)) / DAY_MS;
	if (window.status === "closed")
		return {
			open: false,
			word: t("market.window.closed"),
			when:
				window.opens === null
					? null
					: window.opens < today
						? t("market.window.opensNext")
						: t("market.window.opens", on(window.opens)),
		};
	return {
		open: true,
		word: t("market.window.open"),
		when:
			window.closes < today
				? t("market.window.closesNext")
				: t("market.window.until", on(window.closes)),
	};
}
