import type { RunningSeason } from "../competition/handlers";
import { stageKey } from "../competition/stage-model";
import { max } from "../math/int";
import type { Career } from "./career";
import {
	expiredFacts,
	type NewFact,
	type OpenOffer,
	offerClubs,
	preseasonOffers,
} from "./offers";
import {
	REPUTATION_SEASONS,
	reputationOf,
	type SeasonInput,
	type SeasonRecord,
	seasonRecord,
} from "./reputation";

// The offers of a career as its season goes (plan 14 §6, #1101): the
// preseason draws them, the days played lapse them, and the closed seasons
// the reputation reads are kept in the state, as the facts would give them.

/** What the reputation reads of a season in play: the stages it finished. */
export function seasonInput(season: RunningSeason): SeasonInput {
	return {
		year: season.year,
		competitions: season.formats,
		teams: [...season.graph.teams.values()],
		finished: season.formats.flatMap(({ id: competition, stages }) =>
			stages.flatMap(({ id: stage }) => {
				const progress = season.stages.get(stageKey({ competition, stage }));
				return progress?.done
					? [{ competition, stage, standings: progress.standings.rows }]
					: [];
			}),
		),
	};
}

/** `records` with `closed`, the season of `team` that ends, the last few only. */
export const withClosedSeason = (
	records: readonly SeasonRecord[],
	closed: RunningSeason,
	team: string,
): SeasonRecord[] => withSeasonOf(records, seasonInput(closed), team);

/** `records` with the season `input` of `team`, if it closed it; the last few only. */
export function withSeasonOf(
	records: readonly SeasonRecord[],
	input: SeasonInput,
	team: string,
): SeasonRecord[] {
	const record = seasonRecord(input, team);
	return (record ? [...records, record] : [...records]).slice(
		-REPUTATION_SEASONS,
	);
}

/** The last day played, counted from the season start; -1 before any. */
const lastPlayedDay = ({ playedDays }: RunningSeason) =>
	[...playedDays.values()].reduce(max, -1);

/** The open offers once `season`'s days are played, and those that lapsed (O11). */
export function lapseOffers(
	offers: readonly OpenOffer[],
	season: RunningSeason | undefined,
): { offers: readonly OpenOffer[]; facts: NewFact[] } {
	if (!season || !offers.length) return { offers, facts: [] };
	const facts = expiredFacts(offers, lastPlayedDay(season));
	if (!facts.length) return { offers, facts };
	const gone = new Set(facts.map(({ offerId }) => offerId));
	return {
		offers: offers.filter(({ offerId }) => !gone.has(offerId)),
		facts,
	};
}

/**
 * The preseason's offers to the user of `career` in `season`, just created
 * (O7): drawn on its first day, with the reputation of the closed seasons.
 */
export function preseasonDraw(
	career: Pick<Career, "sacking" | "records" | "team">,
	season: RunningSeason,
): OpenOffer[] {
	const teams = [...season.graph.teams.values()];
	return preseasonOffers({
		seed: season.seed,
		season: season.year,
		day: 0,
		enabled: career.sacking,
		reputation: reputationOf(career.records, { teams }, career.team).value,
		waitedDays: 0,
		clubs: offerClubs(teams),
		current: career.team,
		previous: null,
		region: season.graph.teams.get(career.team)?.region ?? null,
		// Promotions are not a career option yet (decision of 23-11).
		promotion: false,
		open: [],
	}).map(({ offerId, team, expires, kind }) => ({
		offerId,
		team,
		expires,
		kind,
	}));
}
