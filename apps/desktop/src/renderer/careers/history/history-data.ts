import { type CareerTitles, CONTRACT_VERSION } from "@rift-legends/contracts";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useTeamNames } from "../../competition/season";
import { useCoreQuery } from "../../core";
import { clubOf, type Names } from "./from-queries";

// The answers of the core about the history (#1722). The facts that change
// them are among the shared rules of the core's hooks.

const never = () => false;

export function useNames(sessionId: number): Names {
	const { t } = useTranslation();
	const teamName = useTeamNames(sessionId);
	return useMemo(() => ({ t, teamName }), [t, teamName]);
}

/** Who won Worlds, by year. */
export const useWorldChampions = (names: Names, { titles }: CareerTitles) =>
	useMemo(
		() =>
			new Map(
				titles.flatMap(({ event, year, champion }) =>
					event === "worlds" && champion
						? [[year, clubOf(names, champion)] as const]
						: [],
				),
			),
		[titles, names],
	);

/** Every title since the first real year. */
export const useTitles = (sessionId: number) =>
	useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "career.titles", sessionId, params: {} },
		{ affectedBy: never },
	);

export const useYear = (sessionId: number, year: number) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.history",
			sessionId,
			params: { year },
		},
		{ affectedBy: never },
	);

export const useTeamHistory = (sessionId: number, team: string) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.teamHistory",
			sessionId,
			params: { team },
		},
		{ affectedBy: never },
	);
