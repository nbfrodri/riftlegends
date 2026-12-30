import type { CareerOffers, CareerOverview } from "@rift-legends/contracts";
import { seasonOverview } from "../competition/season-overview";
import { nextSlot } from "../competition/season-views";
import { teamProfile } from "../competition/team-profile";
import { adjustmentsOf } from "../finance/season-finances";
import { aiBoardView, userBoardView } from "./board-view";
import type { Career, CareerState } from "./career";
import { clubObjectives } from "./club-objectives";
import { dayReached } from "./day-reached";
import { clubMarket } from "./market-appraisal";
import { everyone, hasPlayed, isUsers } from "./market-people";
import { marketStops } from "./market-stops";
import { standingOf } from "./offer-flow";
import { lastDayOf, workingLanguage } from "./offers";
import { type Reputation, reputationOf } from "./reputation";
import { newResidents } from "./residency-news";
import { idleOn, isPreseason, nextDay } from "./season-days";
import { judged } from "./verdict-grade";

// The career's own queries (plan 14): its home and the offers it gets.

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
export function openRequests({ season: { season }, market }: Career) {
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

/** Whose contract got a season by itself, until the user plays (#1886). */
function extensions(career: Career) {
	const { season } = career.season;
	if (!season || hasPlayed(season, career.team)) return [];
	const players = everyone(season);
	return career.market.extended.flatMap((player) => {
		const found = players.find(({ id }) => id === player);
		return found && isUsers(career, found.team)
			? [{ player, handle: found.handle }]
			: [];
	});
}

/**
 * The `season.overview` query: a career's season also has the market's days,
 * and what of it stops «Continuar» (plan 17, W6).
 */
export function careerSeasonOverview(state: CareerState) {
	const { season = undefined } = state.career ?? {};
	const overview = seasonOverview(season?.season);
	if (!season?.season) return overview;
	const next = nextDay(season, state.career?.searches);
	const today = idleOn(season, next);
	const stops = marketStops(state, next);
	return {
		...overview,
		day: next ?? null,
		...(today !== undefined && { today }),
		...(stops.length && { stops }),
	};
}

/** The `career.overview` query: `null` before `career.create` (I1). */
export function careerOverview(state: CareerState): CareerOverview | null {
	const { career } = state;
	if (!career) return null;
	const { team, set, season, objectives, verdicts } = career;
	const year = season.season?.year ?? 0;
	const day = dayReached(state) ?? null;
	const profile = teamProfile(season, { team });
	const requests = openRequests(career);
	const extended = extensions(career);
	const market = clubMarket(state);
	const residents = market ? newResidents(market) : [];
	const board = userBoardView(career);
	const grades = judged(
		{ formats: season.season?.formats ?? [] },
		objectives,
		verdicts,
	);
	const moves = board?.steps.find((step) => step.season === year)?.objectives;
	return {
		team,
		content: set,
		preseason: isPreseason(season),
		year,
		day,
		next: career.sacked ? null : nextSeries(season.season, team),
		objectives: objectives.map((objective) => {
			const verdict = verdicts.find(({ objective: id }) => id === objective.id);
			if (!verdict) return { ...objective, status: "pending" as const };
			const { objective: id, met, ...detail } = verdict;
			const grade = grades.find((own) => own.id === id)?.grade;
			const moved = moves?.find((own) => own.id === id)?.moved;
			return {
				...objective,
				status: met ? ("met" as const) : ("missed" as const),
				...detail,
				...(grade && { grade }),
				...(moved !== undefined && { moved }),
			};
		}),
		recent: "recent" in profile ? profile.recent : [],
		...(requests.length && { requests }),
		...(residents.length && { residents }),
		...(extended.length && { extended }),
		...(season.season?.pending && { seriesPending: true as const }),
		...(board && { board }),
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
	const objectivesOf = clubObjectives(season, career);
	const { finances } = career;
	const home = teams.get(career.team)?.region ?? null;
	return career.offers.flatMap(({ expires, ...offer }) => {
		const club = teams.get(offer.team);
		if (!club) return [];
		const { competition, region } = club;
		const { leagueRank, leagueSize } = objectivesOf(offer.team);
		const board = aiBoardView(career, season, offer.team);
		const owed = finances
			? adjustmentsOf(finances, offer.team).filter(
					(due) => due.season > season.year,
				)
			: [];
		const { dismissed } = career.aiBoards.get(offer.team) ?? {};
		return [
			{
				...offer,
				until: lastDayOf({ expires }),
				competition,
				leagueRank,
				leagueSize,
				region,
				...workingLanguage(region, home),
				...(board && { board }),
				...(dismissed && { managerSacked: true as const }),
				...(owed.length && { owed }),
			},
		];
	});
}
