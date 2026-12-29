import type { RunningSeason } from "../../competition/handlers";
import { projectSchedule } from "../../competition/season-views";
import { min } from "../../math/int";
import type { CareerState } from "../career";
import { worldPoints } from "../career-past";
import { inheritedOnArrival } from "../objectives";
import { expectation } from "../ranking";
import { dayOf } from "../waiting";
import { mondayOf, weekOf } from "../weeks";
import { nextObjective } from "./club-now";
import type { BetOn, ClubNow } from "./shape";

// The odds a bet is offered at (plan 55, §4 and P5): of the next series, those
// of the world ranking; of a final or an international, a table by the club's
// place in the ranking of its league.

/**
 * How often a club reaches the final of its league's split and any
 * international, by its place in the ranking of its league as they start, in
 * fixed point. From 40 seasons of eight careers of the real content that nobody
 * manages, all leagues together, and never higher for a worse place.
 */
export const REACHED = {
	final: [6800, 4900, 3500, 1800, 1500, 600, 500, 300, 300, 100],
	qualify: [9300, 8400, 7500, 4700, 3800, 2300, 1700, 1400, 1400, 600],
} as const satisfies Partial<Record<BetOn, readonly number[]>>;

/** The internationals the league of `team` can send a club to. */
export function eventsOf({ graph, formats }: RunningSeason, team: string) {
	const league = graph.teams.get(team)?.competition;
	const slots = formats.find(({ id }) => id === league)?.slots ?? [];
	return [...new Set(slots.map(({ to }) => to))];
}

/** The place of `team` in its league, from 0, by the points of the ranking. */
function placeIn(
	{ graph }: RunningSeason,
	points: ReadonlyMap<string, number>,
	team: string,
) {
	const league = graph.teams.get(team)?.competition;
	const pointsOf = (id: string) => points.get(id) ?? 0;
	return [...graph.teams.values()]
		.filter(({ competition }) => competition === league)
		.sort((a, b) => pointsOf(b.id) - pointsOf(a.id) || a.rank - b.rank)
		.findIndex(({ id }) => id === team);
}

/** Whom `team` plays next, once it is known. */
function nextRival(season: RunningSeason, team: string) {
	const next = projectSchedule(season, { team }).find(
		({ status }) => status !== "played",
	);
	return next?.teams.find((other) => other !== team);
}

/** The odds known now: none of what has started or cannot happen. */
export function oddsOf(state: CareerState): ClubNow["odds"] {
	const { career } = state;
	const season = career?.season.season;
	if (!career || !season) return {};
	const { team } = career;
	const { year } = season;
	const day = dayOf(career.season);
	// The ranking the user sees: it moves on Mondays (plan 51).
	const monday = mondayOf(year, weekOf(year, day));
	const points = worldPoints(state, { year, day: min(monday, day) });
	const place = placeIn(season, points, team);
	const split = nextObjective(career);
	const to = eventsOf(season, team);
	const league = { id: "qualify", kind: "qualify" as const, to };
	const [final, qualify] = [REACHED.final[place], REACHED.qualify[place]];
	const rival = nextRival(season, team);
	return {
		...(final !== undefined &&
			split &&
			!inheritedOnArrival(season, team, split) && { final }),
		...(qualify !== undefined &&
			to.length > 0 &&
			!inheritedOnArrival(season, team, league) && { qualify }),
		...(rival && {
			nextSeries: expectation(
				(points.get(team) ?? 0) - (points.get(rival) ?? 0),
			),
		}),
	};
}
