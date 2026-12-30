import type { MarketOverview } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { useTranslation } from "react-i18next";
import { useGameDate } from "../careers/career-session";
import { competitionName, dayDate } from "../competition/names";

/** «5 de marzo», of a day counted from the 1st of January of the season. */
export const dayText = (season: number, day: number, language: string) =>
	new Intl.DateTimeFormat(language, {
		day: "numeric",
		month: "long",
		timeZone: "UTC",
	}).format(new Date(Date.UTC(season, 0, 1 + day)));

/**
 * Whether `day` comes before `date`, the one of the sidebar and the next day
 * played: what the market does then happens on going on.
 */
export const isBefore = (season: number, day: number, date: string) =>
	Date.UTC(season, 0, 1 + day) < Date.parse(date);

const DAY_MS = 86_400_000;

/** How many days there are from `date` to `day` of the season. */
export const daysTo = (season: number, day: number, date: string) =>
	Math.round((Date.UTC(season, 0, 1 + day) - Date.parse(date)) / DAY_MS);

/** Until when something waits for the user, of a day of the season. */
export function useUntil(season: number) {
	const { t, i18n } = useTranslation();
	const today = useGameDate();
	return (day: number) =>
		isBefore(season, day, today)
			? t("market.talks.untilNext")
			: t("career.alerts.until", {
					date: dayDate(season, day, i18n.language),
				});
}

/**
 * The market in two or three words, until when and, before the last day of an
 * open one, how many days are left. The own day
 * of a window that opens or closes on going on would read as already past.
 */
export function windowText(
	{ window, lockedBy }: Pick<MarketOverview, "window" | "lockedBy">,
	{ season, date }: { season: number; date: string },
	t: Translate,
	language: string,
): { open: boolean; word: string; when: string | null; left: number | null } {
	if (lockedBy)
		return {
			open: false,
			left: null,
			word: t("market.window.locked"),
			when: t("market.window.lockedUntil", {
				event: competitionName(t, lockedBy),
			}),
		};
	const on = (day: number) => ({ date: dayText(season, day, language) });
	if (window.status === "closed")
		return {
			open: false,
			left: null,
			word: t("market.window.closed"),
			when:
				window.opens === null
					? null
					: isBefore(season, window.opens, date)
						? t("market.window.opensNext")
						: t("market.window.opens", on(window.opens)),
		};
	const left = daysTo(season, window.closes, date);
	const word = t("market.window.open");
	if (left > 0)
		return {
			open: true,
			left,
			word,
			when: t("market.window.until", on(window.closes)),
		};
	return {
		open: true,
		left: null,
		word,
		when: t(
			left < 0 ? "market.window.closesNext" : "market.window.closesToday",
		),
	};
}
