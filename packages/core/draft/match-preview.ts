import {
	type AiContent,
	type MatchPreview,
	type PreviewTeam,
	ROLES,
} from "@rift-legends/contracts";
import { indexContent } from "../content/content-index";
import { type MentalEdge, mentalEdge } from "../match/mental";
import { CONTESTS, PHASES, profiles, type Scored } from "../match/profile";
import { abs } from "../math";
import { humanTeam, other } from "./outcome";
import { draftedGame, seriesContext } from "./result";
import type { SeriesState } from "./series";

const score = ({ total, causes }: Scored) => ({
	total,
	causes: causes
		.filter((cause) => cause.points !== 0)
		.sort((a, b) => abs(b.points) - abs(a.points))
		.slice(0, 3),
});

function profileRows(state: SeriesState, mine: string): MatchPreview["rows"] {
	if (state.phase !== "result" || !state.config) return [];
	const game = draftedGame(state, state.config, {});
	if (!game.ok) return [];
	const { draft, match, blue, red } = game.setup;
	const { us, them } = profiles(draft, match, blue, red);
	const [own, rival] = mine === blue.team ? [us, them] : [them, us];
	return [
		...PHASES.map((part) => ({
			group: "phases" as const,
			part,
			own: score(own.phases[part]),
			rival: score(rival.phases[part]),
		})),
		...CONTESTS.map((part) => ({
			group: "contests" as const,
			part,
			own: score(own.contests[part]),
			rival: score(rival.contests[part]),
		})),
	];
}

function pressure(
	content: AiContent,
	team: string,
	name: string,
	{ players }: MentalEdge,
): PreviewTeam {
	const roster = indexContent(content).rosters.get(team);
	function extremes(key: "experience" | "resilience") {
		const sorted = ROLES.map((role) => ({
			name: roster?.get(role)?.handle ?? role,
			value: players?.values[role][key] ?? 0,
		})).sort((a, b) => b.value - a.value);
		return { best: sorted[0]?.name ?? "", worst: sorted.at(-1)?.name ?? "" };
	}
	return {
		name,
		experience: extremes("experience"),
		resilience: players?.terms.some((term) => term.key === "resilience")
			? extremes("resilience")
			: null,
	};
}

export function viewPreview(state: SeriesState): MatchPreview | null {
	const { config, content, match } = state;
	if (!config || !content || !match) return null;
	const mine = humanTeam(config);
	if (!mine) return null;
	const rival = other(config, mine);
	const own = match.teams.find((team) => team.id === mine);
	const ai = match.teams.find((team) => team.id === rival);
	if (!own || !ai) return null;
	// Before picks mentalEdge reads only the roster. Evaluate the blue option.
	const roles = { top: "", jungle: "", mid: "", bot: "", support: "" };
	const mental = (team: string) =>
		mentalEdge(
			content,
			match,
			{ team, roles },
			"blue",
			seriesContext(state, config, team),
		);
	const us = mental(mine);
	const them = mental(rival);
	const contest = CONTESTS.find((part) =>
		them.byContest[part]?.causes.some((cause) => cause.key === "adaptation"),
	);
	return {
		stage: config.stage ?? "regular",
		coach: ai.coach,
		blueSide: us.general.causes.find((c) => c.key === "side")?.points ?? 0,
		teams: [
			pressure(content, mine, own.name, us),
			pressure(content, rival, ai.name, them),
		],
		adaptation:
			state.game > 1
				? { rating: ai.adaptation, contest: contest ?? null }
				: null,
		rows: profileRows(state, mine),
	};
}
