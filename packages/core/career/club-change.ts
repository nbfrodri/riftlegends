import type { RunningSeason } from "../competition/handlers";
import type { Outcome } from "../server/dispatcher";
import { reject } from "../server/reject";
import { reviewAiBoards } from "./ai-boards";
import type { CareerState } from "./career";
import { type Asked, clubObjectives } from "./club-objectives";
import { openTalks } from "./market-told";
import { inheritedOnArrival, resolveObjectives } from "./objectives";
import { leaveStaff } from "./staff";
import { handOver } from "./succession";
import { dayOf, NOT_WAITING } from "./waiting";

// Taking or turning down an offer (plan 14 §6, C1 to C5 and C7; #1101). The
// career is kept: the same file, season and series. Only its club changes,
// also in the middle of a season, and with it the board.

/**
 * What the new club's board asks of the user (C7): its objectives for the
 * season, but those the season has already decided. Those under way are
 * marked inherited: missed, they take no trust (decision of 16-12).
 */
function arrivalObjectives(season: RunningSeason, asked: Asked, team: string) {
	const board = clubObjectives(season, asked)(team);
	const decided = new Set(
		resolveObjectives(season, team, board.objectives, []).map(
			({ objective }) => objective,
		),
	);
	return {
		...board,
		objectives: board.objectives
			.filter(({ id }) => !decided.has(id))
			.map((objective) =>
				inheritedOnArrival(season, team, objective)
					? { ...objective, inherited: true as const }
					: objective,
			),
	};
}

/**
 * The `career.acceptOffer` command (C1): the club of the offer is the
 * career's from now on and the old one a new AI manager's, in one block;
 * the other offers lapse. A new board starts: it sets what is left of the season and
 * cannot sack in it (D10), as no season of its own came before. The user's
 * series in play ends first (C3).
 */
export function acceptOffer(
	state: CareerState,
	{ offerId }: { offerId: string },
): Outcome<CareerState> {
	const { career } = state;
	const season = career?.season.season;
	if (!career || !season) return reject("wrong-action");
	const offer = career.offers.find((open) => open.offerId === offerId);
	if (!offer) return reject("offer-expired");
	// Pending until it is played to its end, drafted or simulated.
	if (season.pending) return reject("wrong-action");
	const board = arrivalObjectives(season, career, offer.team);
	const left = leaveStaff(career, dayOf(career.season));
	// The instructions were for the director of that club, with its money.
	const { directorLimits: _, ...kept } = left.career;
	const moved = handOver({
		...kept,
		team: offer.team,
		aiBoards: reviewAiBoards(
			season,
			{ ...career, team: offer.team, sacked: null },
			career.aiBoards,
		),
		season: {
			...career.season,
			season: { ...season, humanTeam: offer.team },
		},
		offers: [],
		objectives: board.objectives,
		verdicts: [],
		history: [],
		sacked: null,
		...NOT_WAITING,
	});
	const next = { ...state, career: moved.career };
	return {
		ok: true,
		state: next,
		facts: [
			{
				type: "career.offerAccepted",
				offerId,
				from: career.team,
				to: offer.team,
			},
			...left.facts,
			...career.offers
				.filter((other) => other !== offer)
				.map((other) => ({
					type: "career.offerExpired",
					offerId: other.offerId,
				})),
			{ type: "career.objectivesSet", ...board },
			// The club of a sacked user was already vacant.
			...(career.sacked
				? []
				: [{ type: "career.vacancyOpened", team: career.team }]),
			...moved.facts,
			...openTalks(next),
		],
	};
}

/**
 * The `career.declineOffer` command (C5): the offer leaves the list, and its
 * club, if it is vacant, hires (plan 52, H1).
 */
export function declineOffer(
	state: CareerState,
	{ offerId }: { offerId: string },
): Outcome<CareerState> {
	const { career } = state;
	if (!career) return reject("wrong-action");
	const offers = career.offers.filter((open) => open.offerId !== offerId);
	if (offers.length === career.offers.length) return reject("offer-expired");
	const answered = handOver({ ...career, offers });
	return {
		ok: true,
		state: { ...state, career: answered.career },
		facts: [{ type: "career.offerDeclined", offerId }, ...answered.facts],
	};
}
