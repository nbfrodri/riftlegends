import type { MarketSearches, PlayerNeed } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { useMoney } from "../../money";

// How the searches read (plan 58): what was asked for, the reasons of each
// name and what kept everybody out.

export type SearchList = MarketSearches["lists"][number];
export type Scout = MarketSearches["available"][number];
export type Candidate = Extract<
	SearchList["found"],
	{ candidates: unknown }
>["candidates"][number];
type Limit = Extract<SearchList["found"], { limit: unknown }>["limit"];

/** The same as the stop that a list brings to its day. */
export const listId = ({
	year,
	until,
	person,
}: Pick<SearchList, "year" | "until" | "person">) =>
	`${year}/${until}/${person}`;

/** Older than anybody plays, and lower than anybody is: no limit. */
export const ANY_AGE = 99;
export const ANY_LEVEL = 0;

/** What was asked for, with the change that would have found someone. */
export function changed(need: PlayerNeed, why: Limit): PlayerNeed {
	if (typeof why === "string") return need;
	const { transfers, wages, maxAge, minLevel } = why;
	return {
		...need,
		transfers: transfers ?? need.transfers,
		wages: wages ?? need.wages,
		maxAge: maxAge ?? need.maxAge,
		minLevel: minLevel ?? need.minLevel,
	};
}

export function useSearchText() {
	const { t, i18n } = useTranslation();
	const { short, money } = useMoney();
	const one = {
		transfers: (value: number) =>
			t("market.search.asked.transfers", { amount: short(value) }),
		wages: (value: number) =>
			t("market.search.asked.wages", { amount: money(value) }),
		maxAge: (value: number) => t("market.search.asked.maxAge", { age: value }),
		minLevel: (value: number) =>
			t("market.search.asked.minLevel", { level: value }),
	};
	/** Only what is asked for: a limit nobody would pass is none. */
	const asked = ({
		transfers,
		wages,
		maxAge,
		minLevel,
		profile,
	}: PlayerNeed) => [
		t(`market.search.profile.${profile}`),
		one.transfers(transfers),
		one.wages(wages),
		...(maxAge < ANY_AGE ? [one.maxAge(maxAge)] : []),
		...(minLevel > ANY_LEVEL ? [one.minLevel(minLevel)] : []),
	];
	const reason = ({ kind, value }: Candidate["reasons"][number]) =>
		t(`market.search.reason.${kind}`, { value });
	function limit(why: Limit) {
		if (typeof why === "string") return t(`market.search.limit.${why}`);
		const { transfers, wages, maxAge, minLevel } = why;
		const changes = [
			transfers !== undefined && one.transfers(transfers),
			wages !== undefined && one.wages(wages),
			maxAge !== undefined && one.maxAge(maxAge),
			minLevel !== undefined && one.minLevel(minLevel),
		]
			.filter((change) => change !== false)
			// Inside a sentence, not as the labels they are elsewhere.
			.map((change) => change.charAt(0).toLowerCase() + change.slice(1));
		return t("market.search.limit.change", {
			changes: new Intl.ListFormat(i18n.language).format(changes),
		});
	}
	return { asked, reason, limit };
}
