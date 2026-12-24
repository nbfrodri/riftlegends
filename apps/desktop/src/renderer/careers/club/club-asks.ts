import type { BoardObjective, CareerTeams } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { competitionName } from "../../competition/names";
import { capitalize, objectiveGoal } from "../objective-text";

// What a board asks, in short: the objectives that ask the same of several
// splits are one (plan 28 §6, #2007).

export type League = CareerTeams["leagues"][number];
export type Club = League["teams"][number];

export interface Ask {
	readonly key: string;
	/** «Final», «MSI o Worlds». */
	readonly short: string;
	/** «Llegar a la final, en los 3 splits.» */
	readonly sentence: string;
	/** The splits it is about, when they are not all. */
	readonly splits?: string;
	/** The events to qualify for, for their logos. */
	readonly events: readonly string[];
}

type Placement = Extract<BoardObjective, { kind: "placement" }>;

export function asksOf(
	t: Translate,
	language: string,
	objectives: readonly BoardObjective[],
): Ask[] {
	const placements = objectives.filter(
		(objective): objective is Placement => objective.kind === "placement",
	);
	const list = (names: string[], type: "conjunction" | "disjunction") =>
		new Intl.ListFormat(language, { type }).format(names);
	const placementAsk = (target: Placement["target"]): Ask | undefined => {
		const own = placements.filter((objective) => objective.target === target);
		const [first] = own;
		if (!first) return undefined;
		const goal = capitalize(objectiveGoal(t, language, first));
		const splits = own.flatMap(({ split }) =>
			split ? [t(`newCareer.split.${split}`)] : [],
		);
		const every = own.length === placements.length;
		const when = splits.length
			? every && splits.length > 1
				? t("newCareer.everySplit", { n: splits.length })
				: t("newCareer.someSplits", { splits: list(splits, "conjunction") })
			: "";
		return {
			key: target,
			short: t(`newCareer.goal.${target}`),
			sentence: `${[goal, when].filter(Boolean).join(", ")}.`,
			...(!every && { splits: list(splits, "conjunction") }),
			events: [],
		};
	};
	return [
		...[...new Set(placements.map(({ target }) => target))].flatMap(
			(target) => placementAsk(target) ?? [],
		),
		...objectives.flatMap((objective): Ask[] =>
			objective.kind === "qualify"
				? [
						{
							key: "qualify",
							short: list(
								objective.to.map((id) => competitionName(t, id)),
								"disjunction",
							),
							sentence: `${capitalize(objectiveGoal(t, language, objective))}.`,
							events: objective.to,
						},
					]
				: [],
		),
	];
}

/** The clubs in a row that are asked the same, together. */
export function groupByAsks(
	clubs: readonly Club[],
	asks: (club: Club) => Ask[],
) {
	const groups: { key: string; asks: Ask[]; clubs: Club[] }[] = [];
	for (const club of clubs) {
		const own = asks(club);
		const sentence = own.map((ask) => ask.sentence).join(" ");
		const last = groups.at(-1);
		if (last?.key === sentence) last.clubs.push(club);
		else groups.push({ key: sentence, asks: own, clubs: [club] });
	}
	return groups;
}
