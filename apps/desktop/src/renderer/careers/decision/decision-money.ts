import type { CareerFinances } from "@rift-legends/contracts";
import { dilemmaName } from "@rift-legends/i18n";
import { useTranslation } from "react-i18next";

// What the decisions of the user move of the money (plan 55, #2090), each
// with the name of its own.

type Moved = NonNullable<CareerFinances["adjusted"]>[number];

/** What they give or take of `limit` in the season on show. */
export const movedNow = (
	{ adjusted = [], season }: Pick<CareerFinances, "adjusted" | "season">,
	limit: Moved["kind"],
) => adjusted.filter((line) => line.season === season && line.kind === limit);

/** The name of the decision, unless this build has it no more. */
export function useDecisionName() {
	const { t } = useTranslation();
	return (situation: string | undefined) =>
		(situation && dilemmaName(t, situation)) || t("career.decision.unnamed");
}
