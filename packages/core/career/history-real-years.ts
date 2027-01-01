import type {
	CareerPlayerCareer,
	HistoryClub,
	RealHonours,
} from "@rift-legends/contracts";
import { realResults } from "./history-club";
import { clubOf } from "./history-titles";
import { realPast } from "./player-record";
import { tournamentOf } from "./tournament";

// The years of a player before the career (plan 27, H2; #1722).

export type Year = CareerPlayerCareer["years"][number];

const differentClubs = (clubs: readonly HistoryClub[]) => [
	...new Map(clubs.map((club) => [club.club, club])).values(),
];

/** The real years before `first`: what he won, and where if it is known. */
export function realYears(
	honours: RealHonours | undefined,
	player: string,
	first: number,
	known: { readonly team: string; readonly since: number } | undefined,
): Year[] {
	const own = honours?.players.find((row) => row.player === player);
	const results = (at: readonly number[], side: "champion" | "runnerUp") =>
		realResults(
			at.flatMap((index) => honours?.competitions[index] ?? []),
			side,
		).filter(({ year }) => year < first);
	const titles = results(own?.titles ?? [], "champion");
	const lostFinals = results(own?.lostFinals ?? [], "runnerUp");
	const past = honours && realPast(honours, player, first);
	const awards = past?.awards ?? [];
	const atClub: number[] = [];
	for (let year = known?.since ?? first; year < first; year++)
		atClub.push(year);
	const years = new Set([
		...[...titles, ...lostFinals, ...awards].map(({ year }) => year),
		...(past?.starterYears ?? []),
		...atClub,
	]);
	return [...years]
		.sort((a, b) => a - b)
		.map((year) => {
			const of = <T extends { readonly year: number }>(rows: readonly T[]) =>
				rows.filter((row) => row.year === year);
			const clubs = [...of(titles), ...of(lostFinals)].map(
				({ team, club }) => ({ team, club }),
			);
			return {
				year,
				real: true,
				clubs: differentClubs([
					...(known && year >= known.since ? [clubOf(known.team)] : []),
					...clubs,
				]),
				place: null,
				games: null,
				rating: null,
				titles: of(titles),
				lostFinals: of(lostFinals),
				awards: of(awards).map((award) => ({
					...award,
					tournament: tournamentOf({
						event: award.event,
						name: award.competition,
					}),
					split: null,
				})),
				mates: [],
				coach: null,
			};
		});
}
