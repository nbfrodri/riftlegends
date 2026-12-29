import {
	type MatchContent,
	type MatchPreview,
	type PreviewExtremes,
	type PreviewPlayer,
	type PreviewRow,
	type PreviewTeam,
	ROLES,
	type TeamStrategy,
} from "@rift-legends/contracts";
import { indexContent } from "../content/content-index";
import { type MentalEdge, mentalEdge } from "../match/mental";
import { CONTESTS, PHASES, profiles, type Scored } from "../match/profile";
import { abs } from "../math";
import { humanTeam, other } from "./outcome";
import { draftedGame, seriesContext } from "./result";
import type { SeriesConfig, SeriesState } from "./series";

// What the next game already counts with, for the user to see it before (#1783).

/** Causes told of each value. */
const TOLD = 3;

/** Balanced levers add nothing to a profile. */
const NO_PLAN: TeamStrategy = {
	tempo: "balanced",
	objectives: "balanced",
	risk: "balanced",
};

/** The mental layer reads who plays, never what they pick. */
const NO_PICKS = { top: "", jungle: "", mid: "", bot: "", support: "" };

const score = ({ total, causes }: Scored) => ({
	total,
	causes: causes
		.filter(({ points }) => points !== 0)
		.sort((a, b) => abs(b.points) - abs(a.points))
		.slice(0, TOLD),
});

const withoutPlan = (match: MatchContent, team: string): MatchContent => ({
	...match,
	teams: match.teams.map((entry) =>
		entry.id === team ? { ...entry, strategy: NO_PLAN } : entry,
	),
});

/**
 * The strength of both teams as the match will read it, with the plan the user
 * has on screen. The rival's plan is still a secret (#1666): it never counts.
 */
function profileOf(
	state: SeriesState,
	config: SeriesConfig,
	mine: string,
	strategy: TeamStrategy,
): MatchPreview["profile"] {
	if (state.phase !== "result" || !state.match) return null;
	const match = withoutPlan(state.match, other(config, mine));
	const game = draftedGame({ ...state, match }, config, { strategy });
	if (!game.ok) return null;
	const { setup } = game;
	const { us, them } = profiles(
		setup.draft,
		setup.match,
		setup.blue,
		setup.red,
	);
	const [own, rival] = mine === setup.blue.team ? [us, them] : [them, us];
	const rows = <Part extends string>(
		parts: readonly Part[],
		ours: Readonly<Record<Part, Scored>>,
		theirs: Readonly<Record<Part, Scored>>,
	): PreviewRow<Part>[] =>
		parts.map((part) => ({
			part,
			own: score(ours[part]),
			rival: score(theirs[part]),
		}));
	return {
		phases: rows(PHASES, own.phases, rival.phases),
		contests: rows(CONTESTS, own.contests, rival.contests),
	};
}

/** The five starters by what they have of `key`; a tie goes to the first role. */
function extremes(
	state: SeriesState,
	team: string,
	{ players }: MentalEdge,
	key: "experience" | "resilience",
): PreviewExtremes | null {
	if (!state.content || !players?.terms.some((term) => term.key === key))
		return null;
	const roster = indexContent(state.content).rosters.get(team);
	const starters = ROLES.flatMap((role): PreviewPlayer[] => {
		const player = roster?.get(role);
		const value = players.values[role][key];
		return player
			? [{ id: player.id, handle: player.handle, role, value }]
			: [];
	});
	const best = starters.reduce((a, b) => (b.value > a.value ? b : a));
	const worst = starters.reduce((a, b) => (b.value < a.value ? b : a));
	return { best, worst: worst.value < best.value ? worst : null };
}

/** `null` until a series with a human team starts. */
export function viewPreview(
	state: SeriesState,
	{ strategy }: { strategy?: TeamStrategy | undefined } = {},
): MatchPreview | null {
	const { config, content, match } = state;
	const mine = config && humanTeam(config);
	if (!mine || !content || !match) return null;
	const sides = [mine, other(config, mine)].map((id) => {
		const team = match.teams.find((entry) => entry.id === id);
		if (!team) throw new Error(`No match data for team ${id}`);
		const edge = mentalEdge(
			content,
			match,
			{ team: id, roles: NO_PICKS },
			"blue",
			seriesContext(state, config, id),
		);
		const contest = CONTESTS.find((part) =>
			edge.byContest[part]?.causes.some(({ key }) => key === "adaptation"),
		);
		const view: PreviewTeam = {
			id,
			name: team.name,
			experience: extremes(state, id, edge, "experience"),
			resilience: extremes(state, id, edge, "resilience"),
		};
		return { team, contest, view };
	});
	const [own, rival] = sides;
	if (!own || !rival) return null;
	const adapts = sides.find(({ contest }) => contest);
	return {
		stage: config.stage ?? "regular",
		teams: [own.view, rival.view],
		coach: rival.team.coach,
		blueSide: match.rules.blueSide,
		adaptation: adapts?.contest
			? {
					team: adapts.team.id,
					rating: adapts.team.adaptation,
					contest: adapts.contest,
				}
			: null,
		profile: strategy ? profileOf(state, config, mine, strategy) : null,
	};
}
