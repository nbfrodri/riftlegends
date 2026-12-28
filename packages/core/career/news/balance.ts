import { byId, groupBy } from "../awards";
import { seasonWindows } from "../market-calendar";
import { weekOf } from "../weeks";
import { knownFact, type NewsWeek } from "./read";
import { type NewsSource, type Story, toCompetition } from "./story";

// What a transfer window leaves in a league, told the week it closes (plan 22;
// #2081): who paid most and the dearest signing. Who got stronger needs the
// level of each squad that day, which no fact keeps.

/** The first clubs by what they spent that the balance is drawn with. */
const SHOWN = 3;

type Window = ReturnType<typeof seasonWindows>[number];

/** The windows that close this week, of every league. */
function closing({ career, year, week }: NewsWeek): readonly Window[] {
	const { season } = career.season;
	if (!season) return [];
	return seasonWindows({ ...season, year }).filter(
		({ closeDay }) => weekOf(year, closeDay) === week,
	);
}

/** The signings a club of the league paid for in the window, the dearest first. */
function paidIn(week: NewsWeek, { league, openDay, closeDay }: Window) {
	const { year, position, graph } = week;
	const earlier = week
		.transfersBefore(year, weekOf(year, openDay), position)
		.flatMap((fact) => knownFact(fact) ?? []);
	return [...earlier, ...week.facts("market.transferred")]
		.flatMap((fact) => {
			if (fact.type !== "market.transferred") return [];
			const { player, to, fee, day = openDay } = fact;
			if (to === null || !fee || day < openDay || day > closeDay) return [];
			if (graph.teams.get(to)?.competition !== league) return [];
			return [{ player, club: to, fee }];
		})
		.sort((a, b) => b.fee - a.fee || byId(a.player, b.player));
}

function balanceOf(week: NewsWeek, window: Window): Story[] {
	const { league, closeDay } = window;
	const paid = paidIn(week, window);
	const spent = [...groupBy(paid, ({ club }) => club)]
		.map(([club, signed]) => ({
			club,
			value: signed.reduce((sum, { fee }) => sum + fee, 0),
		}))
		.sort((a, b) => b.value - a.value || byId(a.club, b.club));
	const days = week.facts(...balance.facts);
	const last = days.filter(({ day }) => day <= closeDay).at(-1) ?? days.at(0);
	const [most] = spent;
	const [dearest] = paid;
	if (!last || !most || !dearest) return [];
	const { position } = last;
	return [
		{
			class: "balance",
			template: "balance",
			position,
			subject: league,
			day: closeDay,
			event: `balance:${league}`,
			values: {
				...{ competition: league, club: most.club, spent: most.value },
				...{ player: dearest.player, fee: dearest.fee },
			},
			importance: 1,
			link: toCompetition(league),
			figure: () => {
				const own = week.clubAt(position);
				return {
					kind: "table",
					unit: "spent",
					rows: spent
						.map((row, index) => ({
							...row,
							place: index + 1,
							own: row.club === own,
						}))
						.filter((row) => row.place <= SHOWN || row.own),
				};
			},
		},
	];
}

export const balance: NewsSource = {
	facts: [
		"market.transferred",
		"career.dayReached",
		"competition.seriesRecorded",
	],
	tell: (week) => closing(week).flatMap((window) => balanceOf(week, window)),
};
