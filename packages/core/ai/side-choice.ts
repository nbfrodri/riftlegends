import type { AiSettings, SideChoice } from "@rift-legends/contracts";
import type { Rng } from "../rng/streams";
import { choose, difficultyOf } from "./choose";
import { type ObjectivePlan, sidePlan } from "./components/map-side";
import type { Component } from "./context";
import { PROFILES } from "./profiles";

/**
 * What each side choice is worth before the personality weighs it (fixed
 * point, plan 05). First pick secures a flexible or top-tier champion; last
 * pick answers the rival's final pick; blue is the map side the match rules
 * favour. Red is only what is left, unless its pits suit the team's plan.
 */
const WORTH: Record<SideChoice, readonly Component[]> = {
	blue: [{ key: "blueSide", points: 12_000 }],
	red: [],
	first: [
		{ key: "flex", points: 8_000 },
		{ key: "meta", points: 6_000 },
	],
	last: [{ key: "matchup", points: 13_000 }],
};

/**
 * What a map side whose pits suit the team's objective plan adds (issue #364).
 * Its own key: the pick weight of `sideObjectives` comes from the pro drafts,
 * which say nothing about the side choice.
 */
const PLAN_SIDE = 16_000;

const worthOf = (
	choice: SideChoice,
	plan: ObjectivePlan | undefined,
): readonly Component[] =>
	(choice === "blue" || choice === "red") && plan && sidePlan(choice) === plan
		? [...WORTH[choice], { key: "planSide", points: PLAN_SIDE }]
		: WORTH[choice];

export interface SideDecision {
	readonly choice: SideChoice;
	readonly total: number;
	readonly components: readonly Component[];
	readonly alternatives: readonly {
		choice: SideChoice;
		total: number;
		chance: number;
	}[];
}

/**
 * The AI's side choice (issue #305): the same draw as a draft decision
 * (plan 07), so the personality weighs each option and the difficulty sets
 * how surely it takes its favourite. A team with its own objective plan
 * (issue #364) also values the map side whose pits suit it.
 */
export const decideSide = (
	rng: Rng,
	options: readonly SideChoice[],
	settings: AiSettings,
	plan?: ObjectivePlan,
): SideDecision => {
	const decision = choose(
		rng,
		options.map((choice) => ({
			champion: choice,
			components: worthOf(choice, plan),
		})),
		PROFILES[settings.personality],
		difficultyOf(settings),
	);
	return {
		choice: decision.champion as SideChoice,
		total: decision.total,
		components: decision.components,
		alternatives: decision.alternatives.map(({ champion, ...rest }) => ({
			choice: champion as SideChoice,
			...rest,
		})),
	};
};
