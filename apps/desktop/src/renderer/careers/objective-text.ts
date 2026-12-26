import type { BoardObjective } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { competitionName } from "../competition/names";

// The board's objectives in words, for Inicio and the board meeting (plan 14).

type Placement = Extract<BoardObjective, { kind: "placement" }>;

/** «llegar a la final». */
export const objectiveTarget = (t: Translate, target: Placement["target"]) =>
	t(`career.picker.target.${target}`);

/** «llegar a la final», «clasificarse para MSI o Worlds». */
export function objectiveGoal(
	t: Translate,
	language: string,
	objective: BoardObjective,
): string {
	if (objective.kind === "placement")
		return objectiveTarget(t, objective.target);
	const events = new Intl.ListFormat(language, {
		type: "disjunction",
	}).format(objective.to.map((id) => competitionName(t, id)));
	return t("career.picker.qualify", { events });
}

/** The competition and split of a placement goal, «LCK Winter Split». */
export const objectiveScope = (t: Translate, objective: Placement) =>
	[
		competitionName(t, objective.competition),
		objective.split && t(`competition.split.${objective.split}`),
	]
		.filter(Boolean)
		.join(" ");

const SPLITS = ["winter", "spring", "summer"] as const;

/** «LCK Winter Split»: what a verdict was on, read from its objective's id. */
export function verdictName(t: Translate, id: string) {
	if (id === "qualify") return t("career.clubTrust.qualify");
	const [competition = id, part] = id.split("/");
	const split = SPLITS.find((name) => name === part);
	return [
		competitionName(t, competition),
		split && t(`competition.split.${split}`),
	]
		.filter(Boolean)
		.join(" ");
}

export const capitalize = (text: string) =>
	text.charAt(0).toLocaleUpperCase() + text.slice(1);
