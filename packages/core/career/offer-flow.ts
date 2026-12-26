import type { RunningSeason, SeasonSession } from "../competition/handlers";
import { stageKey } from "../competition/stage-model";
import type { Career } from "./career";
import type { BoardSeason } from "./objectives";
import {
	expiredFacts,
	type NewFact,
	type OfferContext,
	type OpenOffer,
	offerClubs,
	preseasonOffers,
	receivedFact,
	vacancyOffers,
} from "./offers";
import { prestigeTeams } from "./prestige";
import {
	includingSeason,
	REPUTATION_SEASONS,
	reputationOf,
	type SeasonInput,
	type SeasonRecord,
} from "./reputation";
import { dayOf, waitedDays } from "./waiting";

// The offers of a career as its season goes (plan 14 §6, #1101): the
// preseason draws them, the days played lapse them, and the closed seasons
// the reputation reads are kept in the state, as the facts would give them.

/** What the reputation reads of a season in play: the stages it finished. */
export function seasonInput(season: BoardSeason): SeasonInput {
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

/**
 * The user's records with `season`, the last few only. It counts for the club
 * the user ends it with, up to the day the user leaves it: once sacked, their
 * records already have what that club had finished.
 */
export const withClosedSeason = (
	{ records, team, sacked }: Pick<Career, "records" | "team" | "sacked">,
	season: RunningSeason,
): readonly SeasonRecord[] =>
	sacked ? records : withSeasonOf(records, seasonInput(season), team);

/** `records` with the season `input` of `team`, if it closed it; the last few only. */
export function withSeasonOf(
	records: readonly SeasonRecord[],
	input: SeasonInput,
	team: string,
): SeasonRecord[] {
	return includingSeason(records, input, team).slice(-REPUTATION_SEASONS);
}

/** The offers still open on this day and those that lapsed (O11). */
function lapseOffers(
	offers: readonly OpenOffer[],
	day: number,
): { offers: readonly OpenOffer[]; facts: NewFact[] } {
	const facts = expiredFacts(offers, day);
	if (!facts.length) return { offers, facts };
	const gone = new Set(facts.map(({ offerId }) => offerId));
	return {
		offers: offers.filter(({ offerId }) => !gone.has(offerId)),
		facts,
	};
}

/** What the offers read of a career. */
type OfferCareer = Pick<
	Career,
	"sacking" | "records" | "team" | "sacked" | "waitingSince" | "finances"
>;

/**
 * The user's reputation in `season` (R1). A sacked user earns nothing from it:
 * only its clubs count, for the level of their league.
 */
export const standingOf = (
	{ records, sacked, team }: Pick<Career, "records" | "sacked" | "team">,
	season: RunningSeason,
) =>
	reputationOf(
		records,
		sacked ? { teams: [...season.graph.teams.values()] } : seasonInput(season),
		team,
	);

/** The newly opened preseason has no results. Vacancies include completed leagues. */
function offerContext(
	career: OfferCareer,
	season: RunningSeason,
	day: number,
	open: readonly OpenOffer[],
): OfferContext {
	return {
		seed: season.seed,
		season: season.year,
		day,
		enabled: career.sacking,
		reputation: standingOf(career, season).value,
		waitedDays: waitedDays(career, season.year, day),
		clubs: offerClubs(prestigeTeams(season, career.finances)),
		current: career.sacked ? null : career.team,
		previous: career.sacked ? career.team : null,
		region: season.graph.teams.get(career.team)?.region ?? null,
		// Promotions are not a career option yet (decision of 23-11).
		promotion: false,
		open,
	};
}

const openOffer = ({ offerId, team, expires, kind }: OpenOffer): OpenOffer => ({
	offerId,
	team,
	expires,
	kind,
});

export function preseasonDraw(
	career: OfferCareer,
	season: RunningSeason,
	impatient: ReadonlySet<string>,
) {
	const context = offerContext(career, season, 0, []);
	return preseasonOffers({ ...context, impatient }).map(openOffer);
}

/** Lapse old offers before checking which vacant clubs can offer today (O9, O12). */
export function updateOffers(
	career: Career,
	session: SeasonSession,
	vacancies: readonly string[],
) {
	const { season } = session;
	if (!season || (!career.offers.length && !vacancies.length))
		return { offers: career.offers, facts: [] };
	// A partial batch has already reached its day, before playedDays is committed.
	const day = dayOf(session);
	const lapsed = lapseOffers(career.offers, day);
	if (!vacancies.length) return lapsed;
	const received = vacancyOffers({
		...offerContext(career, season, day, lapsed.offers),
		vacancies,
	}).map(openOffer);
	return {
		offers: [...lapsed.offers, ...received],
		facts: [...lapsed.facts, ...received.map(receivedFact)],
	};
}
