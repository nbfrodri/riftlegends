import { min } from "../../math/int";
import type { SplitObjective, Target } from "./shape";

// The steps of an objective (plan 55 §3): not last, playoffs, top 4, final.
// Two targets that ask for the same place in a split are one step.

interface Step {
	readonly target: Target;
	/** The worst place that meets it. */
	readonly place: number;
}

const placeOf = (target: Target, { playoffs, teams }: SplitObjective) =>
	min({ final: 2, top4: 4, playoffs, notLast: teams - 1 }[target], teams - 1);

/** From the hardest to the easiest. */
function stepsOf(split: SplitObjective): Step[] {
	const targets: Target[] = ["final", "top4", "playoffs", "notLast"];
	const steps = targets.map((target) => ({
		target,
		place: placeOf(target, split),
	}));
	return steps
		.filter(
			({ place }, index) =>
				steps.findIndex((other) => other.place === place) === index,
		)
		.sort((a, b) => a.place - b.place);
}

/** The step above what `split` asks and above `achieved`, if it says a place. */
export function stepAbove(split: SplitObjective, achieved = split.teams) {
	const asked = placeOf(split.target, split);
	return stepsOf(split)
		.filter(({ place }) => place < min(asked, achieved))
		.at(-1);
}

export function stepBelow(split: SplitObjective) {
	const asked = placeOf(split.target, split);
	return stepsOf(split).find(({ place }) => place > asked);
}
