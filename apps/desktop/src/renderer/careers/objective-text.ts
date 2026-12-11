import type { BoardObjective } from "@rift-legends/contracts";
import type { useTranslation } from "react-i18next";
import { competitionName } from "../competition/names";

// The board's objectives in words, for Inicio and the board meeting (plan 14).

type Translate = ReturnType<typeof useTranslation>["t"];

/**
 * «llegar a la final», «clasificarse para MSI o Worlds». The return type is
 * spelled out: inferring it from `t` over the whole catalog is too deep for tsc.
 */
export function objectiveGoal(
	t: Translate,
	language: string,
	objective: BoardObjective,
): string {
	if (objective.kind === "placement")
		return t(`career.picker.target.${objective.target}`);
	const events = new Intl.ListFormat(language, {
		type: "disjunction",
	}).format(objective.to.map((id) => competitionName(t, id)));
	return t("career.picker.qualify", { events });
}

/** The competition and split of a placement goal, «LCK Winter Split». */
export const objectiveScope = (
	t: Translate,
	objective: Extract<BoardObjective, { kind: "placement" }>,
) =>
	[
		competitionName(t, objective.competition),
		objective.split && t(`competition.split.${objective.split}`),
	]
		.filter(Boolean)
		.join(" ");

export const capitalize = (text: string) =>
	text.charAt(0).toLocaleUpperCase() + text.slice(1);
