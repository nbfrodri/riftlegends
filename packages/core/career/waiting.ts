import { careerFacts } from "@rift-legends/contracts";
import { daysInYear } from "../competition/calendar-windows";
import type { SeasonSession } from "../competition/handlers";
import { nextSlot } from "../competition/season-views";
import type { CommandHandler, Emitted } from "../server/dispatcher";
import { reject } from "../server/reject";
import type { Career, CareerState } from "./career";
import { offersToAnswer } from "./offers";
import { FIRST_DAY, lastDayOf } from "./season-days";

// The wait after a sacking (plan 14 §6, W1 to W5; #1102). The user has no club
// until they take an offer: the season goes on without them, and the career
// ends if the next one starts first. The state keeps the sacking; when the
// wait started and whether the career ended come from the facts.

type Wait = Pick<Career, "waitingSince" | "ended">;

export const NOT_WAITING: Wait = { waitingSince: null, ended: null };

/**
 * The season day a career is on: a day in play, the last closed or the one it
 * rests on. With none yet, the day the first season starts on.
 */
export const dayOf = (session: SeasonSession) =>
	lastDayOf(session) ?? FIRST_DAY;

/**
 * The season with every series left to the AI (W4). It adds no key, so a career
 * read back saves the same bytes.
 */
export const withoutUser = (session: SeasonSession): SeasonSession =>
	session.season
		? {
				...session,
				season: {
					...session.season,
					humanTeam: undefined,
					...(session.season.pending && { pending: undefined }),
				},
			}
		: session;

/** The days without a club on `day` of the season `year` (O13). */
export function waitedDays(
	{ sacked, waitingSince }: Pick<Career, "sacked" | "waitingSince">,
	year: number,
	day: number,
) {
	if (!sacked || waitingSince === null) return 0;
	const before = year > sacked.season ? daysInYear(sacked.season) : 0;
	return before + day - waitingSince;
}

/**
 * The season the user had until to find a club starts on `day`, that of its
 * first series: the market's days before it are still theirs (W3).
 */
const waitIsOver = ({ sacked, season: { season } }: Career, day: number) =>
	sacked !== null &&
	season !== undefined &&
	season.year > sacked.season &&
	nextSlot(season)?.day === day;

/**
 * `season.playDay` while the user waits for a club: every open offer is
 * answered first (W2), and the season they had until does not start (W3).
 */
export const orWait =
	<P extends { readonly day: number }>(
		playDay: CommandHandler<CareerState, P>,
	): CommandHandler<CareerState, P> =>
	(state, payload) => {
		const { career } = state;
		if (!career?.sacked) return playDay(state, payload);
		if (offersToAnswer(career.offers, false).length)
			return reject("wrong-action", { expected: "career.acceptOffer" });
		// The day must be the next one, as in any season, to end the career.
		const played = playDay(state, payload);
		if (!played.ok || !waitIsOver(career, payload.day)) return played;
		const ended = "unemployed";
		return {
			ok: true,
			state: { ...state, career: { ...career, ended } },
			facts: [{ type: "career.ended", reason: ended }],
		};
	};

/** The wait the facts tell of, for a career read back. */
export function restoreWait(
	sacked: Career["sacked"],
	facts: readonly Emitted[],
): Wait {
	let wait = NOT_WAITING;
	if (!sacked) return wait;
	for (const row of facts) {
		if (row.type !== "career.waitingStarted" && row.type !== "career.ended")
			continue;
		const fact = careerFacts.schema.safeParse(row).data;
		if (fact?.type === "career.waitingStarted")
			wait = { waitingSince: fact.day, ended: null };
		else if (fact?.type === "career.ended")
			wait = { ...wait, ended: fact.reason };
	}
	return wait;
}
