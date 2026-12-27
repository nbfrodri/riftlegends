import { useTranslation } from "react-i18next";
import type { Honour } from "./history-view";
import { useFinish } from "./use-finish";

/** A year in words: its place, what was won and which finals were lost. */
export function useYearLines() {
	const { t } = useTranslation();
	const finish = useFinish();
	return ({
		place,
		league,
		titles,
		lostFinals,
	}: {
		place: number | null;
		league: string;
		titles: readonly Honour[];
		lostFinals: readonly Honour[];
	}) => [
		...(place === null
			? []
			: [t("history.placeIn", { place: finish(place), league })]),
		...titles.map(({ name }) => t("history.title", { competition: name })),
		...lostFinals.map(({ name }) =>
			t("history.lostFinal", { competition: name }),
		),
	];
}

export const linesOf = (lines: readonly string[]) =>
	lines.map((line) => (
		<span key={line} className="block">
			{line}
		</span>
	));
