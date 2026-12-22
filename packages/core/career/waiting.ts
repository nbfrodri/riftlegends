import { careerFacts } from "@rift-legends/contracts";
import { daysInYear } from "../competition/calendar-windows";
import type { SeasonSession } from "../competition/handlers";
import { max } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";

// The wait after a sacking (plan 14 §6, W1 to W5; #1102). The user has no club
// until they take an offer: the season goes on without them, and the career
// ends if the next one starts first. The state keeps the sacking; when the
// wait started and whether the career ended come from the facts.

type Wait = Pick<Career, "waitingSince" | "ended">;

export const NOT_WAITING: Wait = { waitingSince: null, ended: null };

/** The season day a command has reached: a day in play, or the last closed. */
export const dayOf = ({ season, dayLog }: SeasonSession) =>
	dayLog?.day ?? [...(season?.playedDays.values() ?? [])].reduce(max, -1);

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

/** The season the user had until to find a club is about to start (W3). */
export const waitIsOver = ({ sacked, season }: Career) =>
	sacked !== null && (season.season?.year ?? 0) > sacked.season;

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
