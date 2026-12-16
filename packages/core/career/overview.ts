import type {
	CareerOverview,
	CareerTeams,
	ContentSet,
} from "@rift-legends/contracts";
import { seasonBody } from "../competition/exhibition";
import { seasonOverview } from "../competition/season-overview";
import { projectSchedule } from "../competition/season-views";
import { teamProfile } from "../competition/team-profile";
import type { Career, CareerState } from "./career";
import { boardObjectives } from "./objectives";
import { boardTrust } from "./sacking";
import { currentSeason } from "./sacking-state";

// The career's own queries (plan 14): its home, and the teams to pick from
// before it exists.

/** The team's next series to play, or `null` (I1). */
function nextSeries(
	season: Parameters<typeof projectSchedule>[0] | undefined,
	team: string,
): CareerOverview["next"] {
	const slot =
		season &&
		projectSchedule(season, { team }).find(({ status }) => status !== "played");
	if (!slot) return null;
	const { id, competition, stage, day, bestOf, round, teams } = slot;
	const format = season.formats.find((entry) => entry.id === competition);
	return {
		series: id,
		competition,
		stage,
		day,
		...(bestOf !== undefined && { bestOf }),
		...(round && { round }),
		fearless: format?.fearless ?? "hard",
		opponent: teams.find((entrant) => entrant !== team) ?? null,
	};
}

/** The board's trust and what moved it, from the verdicts so far (T4). */
function boardOf(career: Career) {
	const current = currentSeason(career);
	const { trust, steps } = boardTrust([
		...career.history,
		...(current ? [current] : []),
	]);
	return {
		trust,
		steps: steps.map((step) => ({
			...step,
			objectives: step.objectives.map(({ id, met }) => ({ id, met })),
		})),
	};
}

/** The `career.overview` query: `null` before `career.create` (I1). */
export function careerOverview({ career }: CareerState): CareerOverview | null {
	if (!career) return null;
	const { team, set, season, objectives, verdicts } = career;
	const { year, day } = seasonOverview(season.season);
	const profile = teamProfile(season, { team });
	return {
		team,
		content: set,
		year,
		day,
		next: nextSeries(season.season, team),
		objectives: objectives.map((objective) => {
			const verdict = verdicts.find(({ objective: id }) => id === objective.id);
			if (!verdict) return { ...objective, status: "pending" as const };
			const { objective: _, met, ...detail } = verdict;
			return {
				...objective,
				status: met ? ("met" as const) : ("missed" as const),
				...detail,
			};
		}),
		recent: "recent" in profile ? profile.recent : [],
		...(career.sacking && { board: boardOf(career) }),
		...(career.sacked && { sacked: career.sacked }),
	};
}

/**
 * The `career.teams` query (E1): the leagues of a packaged content set that
 * have teams, each team with what its board would ask. It needs no career.
 */
export function careerTeams(
	{ setup }: CareerState,
	{ content }: { content: ContentSet },
): CareerTeams {
	const loaded = setup.content[content]();
	const body = seasonBody(content, loaded);
	const info = new Map(loaded.match.teams.map((team) => [team.id, team]));
	return {
		year: body.year,
		leagues: body.competitions.flatMap((league) => {
			const teams = body.teams
				.filter(({ competition }) => competition === league.id)
				.map(({ id }) => {
					const { name = id, short } = info.get(id) ?? {};
					return {
						id,
						name,
						...(short && { short }),
						...boardObjectives(body, id),
					};
				})
				.sort((a, b) => a.leagueRank - b.leagueRank);
			return league.kind === "league" && teams.length
				? [{ id: league.id, teams }]
				: [];
		}),
	};
}
