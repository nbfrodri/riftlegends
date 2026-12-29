import type { OpenPromise } from "@rift-legends/contracts";
import type { Career, CareerState } from "../career";
import { clubFinances, seasonWages } from "../market-budget";
import { calendarDay } from "../weeks";
import type { Promised } from "./state";

// What the user has promised or bet and how it goes (plan 55, P1; #2088), for
// the screen of #2090. It never tells what the user could not know: the value
// a renewal has to reach stays a range in the player's card.

/** The wages, and the cap they have to fit once its raise is given back. */
function progressOf(
	career: Career,
	{ on, dilemma }: Promised,
): OpenPromise["progress"] {
	const { season } = career.season;
	const club = season && clubFinances({ career, season }, career.team);
	if (on.kind !== "wagesUnderCap" || !club) return null;
	const raised = (career.finances?.adjustments ?? [])
		.filter((line) => line.dilemma === dilemma && line.until !== undefined)
		.reduce((sum, { amount }) => sum + amount, 0);
	return { value: seasonWages(club).value, goal: club.wageCap - raised };
}

/** The `career.promises` query. */
export function promisesView({ career }: CareerState): OpenPromise[] {
	const season = career?.season.season;
	if (!career || !season) return [];
	return career.dilemmas.promises.map((promise) => {
		const { season: _, bar: __, until, kept, broken, ...told } = promise;
		return {
			...told,
			...{ kept: [...kept], broken: [...broken] },
			day: until === undefined ? null : until - calendarDay(season.year, 0),
			progress: progressOf(career, promise),
		};
	});
}
