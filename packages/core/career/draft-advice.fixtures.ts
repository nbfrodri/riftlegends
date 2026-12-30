import {
	type AiSettings,
	draftAdvice,
	draftView,
	type StaffMember,
} from "@rift-legends/contracts";
import { decideTurn } from "../draft/ai-decision";
import { turn } from "../draft/game";
import { metaTiers } from "../meta/power";
import { type MetaReader, metaReading, readTiers } from "../meta/reading";
import { NEUTRAL_STYLE } from "../meta/region-style";
import { type careerCore, draftTurn } from "./career.fixtures";
import { staffPerson } from "./staff.fixtures";

// The user's draft in a career and what its advice must be (plan 29).

export type AdviceGame = ReturnType<typeof careerCore>;

export const view = (game: AdviceGame) =>
	draftView.parse(game.query("draft.view", {}));
export const ask = (game: AdviceGame) =>
	draftAdvice.parse(game.query("draft.advice", {}));

/** The user's next series, up to its draft. */
export function startSeries(game: AdviceGame) {
	while (!game.season()?.season?.pending) {
		const { day } = game.query("season.overview", {});
		if (day === null) throw new Error("no series");
		game.send("season.playDay", { day });
	}
	game.send("season.playSeries", { series: game.season()?.season?.pending });
}

/** Drafts until it is the user's turn to do `action`. */
export function reach(
	game: AdviceGame,
	action: "ban" | "pick",
	team = "forge",
) {
	for (;;) {
		const { turn } = view(game);
		if (!turn) throw new Error("draft ended");
		if (turn.team === team && turn.action === action) return;
		draftTurn(game, team);
	}
}

export const withAttributes = (
	person: StaffMember,
	values: Partial<StaffMember["attributes"]>,
) => ({
	...person,
	attributes: { ...person.attributes, ...values },
});

/** A staff that reads the meta as badly as it can: its error shows the most. */
export const UNREADING_STAFF = [
	withAttributes(staffPerson("ana", "forge", { role: "headCoach" }), {
		metaReading: 0,
		analysis: 0,
	}),
	withAttributes(staffPerson("bo", "forge", { role: "assistantCoach" }), {
		preparation: 0,
	}),
];

/** The decision of the user's turn with the reading of `reader`, and with the true meta. */
export function decisionAt(
	game: AdviceGame,
	reader: Partial<MetaReader> = {},
	settings: AiSettings = { personality: "comfort", difficulty: "easy" },
) {
	const state = game.season()?.human?.state;
	const career = game.session().state.career;
	const next = state?.draft && turn(state.draft);
	if (
		!career ||
		!state?.config ||
		!state.content ||
		!next ||
		next.action === "roles"
	)
		throw new Error("no draft");
	const {
		config,
		content: { champions },
	} = state;
	const { action } = next;
	const reading = metaReading(
		{
			careerSeed: 5,
			team: career.team,
			style: NEUTRAL_STYLE,
			analysis: 0,
			practice: 0,
			...reader,
		},
		{ current: career.meta },
		champions,
	);
	const decide = (tiers?: ReturnType<typeof readTiers>) =>
		decideTurn(state, config, { ...next, action }, settings, "assist", tiers);
	return {
		read: decide(readTiers(reading, champions)),
		actual: decide(metaTiers(career.meta, champions)),
		plain: decide(),
	};
}
