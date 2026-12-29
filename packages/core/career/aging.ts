import { developmentAge, roleMedianAges } from "../players/age";
import type { Career } from "./career";

// How old the players of a career are in a season: the same age for what they
// are worth (plan 30) and for what the year makes of them (plan 16).

/** The same date for staff and players, including in the preseason. */
export const ageDate = (year: number) => `${year}-01-15`;

type AgedPlayers = Parameters<typeof roleMedianAges>[0];
/** The medians of a career's players, of the last day they were asked for. */
const knownMedians = new WeakMap<
	AgedPlayers,
	{ readonly today: string; readonly ages: ReturnType<typeof roleMedianAges> }
>();

/** `roleMedianAges`, which reads every player, once per career and year. */
function mediansOf(players: AgedPlayers, today: string) {
	const known = knownMedians.get(players);
	if (known?.today === today) return known.ages;
	const ages = roleMedianAges(players, today);
	knownMedians.set(players, { today, ages });
	return ages;
}

/**
 * His age in the season `year`, and whether it is estimated: that of 15
 * January, whatever day of November its preseason opens on, so each preseason
 * adds a year to everyone.
 */
export function agingIn(
	{ content }: Pick<Career, "content">,
	year: number,
	player: AgedPlayers[number],
) {
	const today = ageDate(year);
	const medians = mediansOf(content.content.players, today);
	return developmentAge(player, today, medians);
}
