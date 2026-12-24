import type {
	CareerOffers,
	CareerOverview,
	CareerTeams,
	ContentSet,
} from "@rift-legends/contracts";
import { seasonBody } from "../competition/exhibition";
import { seasonOverview } from "../competition/season-overview";
import { nextSlot } from "../competition/season-views";
import { teamProfile } from "../competition/team-profile";
import type { Career, CareerState } from "./career";
import { everyone } from "./market-people";
import { boardObjectives } from "./objectives";
import { standingOf } from "./offer-flow";
import { workingLanguage } from "./offers";
import { prestigeContent } from "./prestige";
import { type Reputation, reputationOf } from "./reputation";
import { boardTrust } from "./sacking";
import { currentSeason, isProtectedYear } from "./sacking-state";

// The career's own queries (plan 14): its home, and the teams to pick from
// before it exists.

/** The team's next series to play, or `null` (I1). */
function nextSeries(
	season: Parameters<typeof nextSlot>[0] | undefined,
	team: string,
): CareerOverview["next"] {
	const slot = season && nextSlot(season, team);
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
		protected: isProtectedYear(career),
	};
}

/** The reputation the user's offers are drawn with (R1). */
export function userReputation(career: Career) {
	const { season } = career.season;
	return reputationView(
		season
			? standingOf(career, season)
			: reputationOf(career.records, null, career.team),
	);
}

/** A manager's reputation, each part out of its share. */
export function reputationView({ value, seasons, parts }: Reputation) {
	const part = (key: keyof Reputation["parts"]) => ({
		points: parts[key].points,
		max: parts[key].weight * 100,
	});
	return {
		value,
		seasons,
		parts: {
			placements: part("placements"),
			titles: part("titles"),
			level: part("level"),
		},
	};
}

/** What the user's players ask for and nobody has answered. */
function openRequests({ season: { season }, market }: Career) {
	if (!season) return [];
	const handles = new Map<string, string>(
		everyone(season).map(({ id, handle }) => [id, handle]),
	);
	return market.requests
		.filter(({ status }) => status === "open")
		.map(({ player, kind, until }) => ({
			player,
			handle: handles.get(player) ?? player,
			kind,
			until,
		}));
}

/** The `career.overview` query: `null` before `career.create` (I1). */
export function careerOverview({ career }: CareerState): CareerOverview | null {
	if (!career) return null;
	const { team, set, season, objectives, verdicts } = career;
	const { year, day } = seasonOverview(season.season);
	const profile = teamProfile(season, { team });
	const requests = openRequests(career);
	return {
		team,
		content: set,
		year,
		day,
		next: career.sacked ? null : nextSeries(season.season, team),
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
		...(requests.length && { requests }),
		...(season.season?.pending && { seriesPending: true as const }),
		...(career.sacking && { board: boardOf(career) }),
		...(!career.sacking &&
			!career.sackingChosen && { canEnableSacking: true as const }),
		reputation: userReputation(career),
		...(career.sacked && { sacked: career.sacked }),
		...(career.ended && { ended: career.ended }),
	};
}

/** The `career.offers` query: the open offers and what their clubs are (O9). */
export function careerOffers({ career }: CareerState): CareerOffers {
	const season = career?.season.season;
	if (!career || !season) return [];
	const { teams } = season.graph;
	const content = prestigeContent(season, career.finances);
	const home = teams.get(career.team)?.region ?? null;
	return career.offers.flatMap((offer) => {
		const club = teams.get(offer.team);
		if (!club) return [];
		const { competition, region } = club;
		const { leagueRank, leagueSize } = boardObjectives(content, offer.team);
		return [
			{
				...offer,
				competition,
				leagueRank,
				leagueSize,
				region,
				...workingLanguage(region, home),
			},
		];
	});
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
