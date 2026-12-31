import type { NewsValues } from "@rift-legends/contracts";
import { stageKey } from "../../competition/stage-model";
import { groupBy } from "../awards";
import { finals, seriesEvent, seriesFigure } from "./competitions";
import { recorded } from "./games";
import { isKnockout, isOf, knockoutsAt, splitAt, splitsIn } from "./knockouts";
import { clubsFigure, outOf } from "./leagues";
import type { NewsWeek } from "./read";
import {
	eventOf,
	type NewsSource,
	ownFirst,
	type Story,
	toCompetition,
} from "./story";

// The news of the internationals (plan 22; #2234): who goes, how each one is
// after a week, and its finalists.

/** The internationals with anything of the week, each with its stages. */
function eventsOfWeek(week: NewsWeek) {
	const { graph } = week;
	const named = week.facts(
		"competition.drawn",
		"competition.stageFinished",
		"competition.seriesRecorded",
	);
	return [...new Set(named.map(({ competition }) => competition))]
		.filter((competition) => !graph.leagues.has(competition))
		.map((competition) => ({
			competition,
			nodes: splitsIn(week, competition).flat(),
		}));
}
type Event = ReturnType<typeof eventsOfWeek>[number];

type State = Pick<Story, "position" | "day" | "figure"> & {
	readonly template: Extract<Story["template"], `event${string}`>;
	readonly values: Omit<NewsValues, "competition">;
};

/** The stages that ended and who goes on from them. */
function through(week: NewsWeek, { competition, nodes }: Event) {
	const ended = week
		.facts("competition.stageFinished")
		.filter((fact) => fact.competition === competition);
	const last = ended.at(-1);
	if (!last) return undefined;
	const { stillIn } = splitAt(week, nodes);
	const field = ended.flatMap(({ standings }) =>
		standings.map(({ team }) => team),
	);
	const own = week.clubAt(last.position);
	const clubs = ownFirst(
		field.filter((club) => stillIn.has(club)),
		own,
	);
	if (!clubs.length) return undefined;
	return {
		...{ template: "eventThrough", position: last.position, day: last.day },
		values: { clubs },
		figure: clubsFigure(clubs, []),
	} satisfies State;
}

/** In a Swiss stage, those who have not lost. */
function unbeaten(week: NewsWeek, { competition, nodes }: Event) {
	const last = recorded(week)
		.filter((fact) => fact.competition === competition)
		.at(-1);
	const node = nodes.find(
		({ ref, stage }) =>
			last && stageKey(ref) === stageKey(last) && stage.play.type === "swiss",
	);
	if (!last || !node) return undefined;
	const { played } = splitAt(week, [node]);
	const lost = new Set(played.map(({ opponent }) => opponent));
	const won = new Set(played.map(({ team }) => team));
	const clubs = ownFirst(
		[...won].filter((club) => !lost.has(club)),
		week.clubAt(last.position),
	);
	if (!clubs.length) return undefined;
	return {
		...{ template: "eventUnbeaten", position: last.position, day: last.day },
		values: { clubs },
		figure: clubsFigure(clubs, []),
	} satisfies State;
}

/** Those who fell: in the knockouts, or for good in a Swiss stage. */
function eliminated(week: NewsWeek, { competition, nodes }: Event) {
	const last = recorded(week)
		.filter((fact) => fact.competition === competition)
		.at(-1);
	if (!last) return undefined;
	const knockouts = nodes.filter(isKnockout(nodes));
	const { out, stillIn, alive } = knockoutsAt(week, nodes, knockouts);
	const own = week.clubAt(last.position);
	const clubs = outOf(week, competition, out, own);
	if (!clubs.length) return undefined;
	return {
		...{ template: "eventOut", position: last.position, day: last.day },
		values: { clubs },
		// Once it is over its title tells who won it, and nobody is still in.
		figure: clubsFigure(stillIn.size ? ownFirst(alive, own) : [], clubs),
	} satisfies State;
}

/** What tells best how an event goes; before all, that the user's is out. */
function stateOf(week: NewsWeek, event: Event, isOver: boolean) {
	const fallen = eliminated(week, event);
	const isOwn =
		fallen && fallen.values.clubs[0] === week.clubAt(fallen.position);
	if (isOwn) return fallen;
	// Its title tells the week that ends it.
	if (isOver) return undefined;
	return (
		through(week, event) ??
		unbeaten(week, event) ??
		fallen ??
		drawn(week, event)
	);
}

/** The first tie of a draw: the user's club's, or of its league, or the first. */
function drawn(week: NewsWeek, { competition }: Event) {
	const draws = week
		.facts("competition.drawn")
		.filter((fact) => fact.competition === competition);
	const last = draws.at(-1);
	if (!last) return undefined;
	const own = week.clubAt(last.position);
	const leagueOf = (club: string) => week.graph.teams.get(club)?.competition;
	const league = own === null ? undefined : leagueOf(own);
	const pairs = draws.flatMap((fact) => fact.pairs);
	const isOwn = (club: string) => club === own;
	const isNear = (club: string) =>
		league !== undefined && leagueOf(club) === league;
	const pair =
		pairs.find((one) => one.some(isOwn)) ??
		pairs.find((one) => one.some(isNear)) ??
		pairs[0];
	if (!pair) return undefined;
	const [first, second] = pair;
	const isSecond =
		isOwn(second) || (!isOwn(first) && !isNear(first) && isNear(second));
	const [club, rival] = isSecond ? [second, first] : [first, second];
	return {
		...{ template: "eventDraw", position: last.position, day: last.day },
		values: { club, rival },
		figure: clubsFigure([club, rival], []),
	} satisfies State;
}

/** The two clubs of the final, once the format knows either of them. */
function finalists(
	week: NewsWeek,
	{ competition, nodes }: Event,
): { clubs: readonly string[]; isOver: boolean } {
	const title = week
		.titles()
		.find((won) => won.year === week.year && won.competition === competition);
	if (title)
		return {
			clubs: [title.team, title.runnerUp].filter((club) => club !== null),
			isOver: true,
		};
	const { season } = week.career.season;
	const last = nodes.at(-1);
	const matches =
		season?.year === week.year && last
			? season.stages.get(stageKey(last.ref))?.bracket?.matches
			: undefined;
	const final =
		matches?.find(({ side }) => side === "final") ?? matches?.at(-1);
	return {
		clubs: [final?.teamA, final?.teamB].filter(
			(club) => club !== null && club !== undefined,
		),
		isOver: false,
	};
}

/** Each club that won its place in the final this week, by its last series. */
function reached(week: NewsWeek, event: Event): Story[] {
	const { competition, nodes } = event;
	const { clubs, isOver } = finalists(week, event);
	const all = week.yearSeries().filter(isOf(nodes));
	const before = isOver ? all.slice(0, -1) : all;
	return clubs.flatMap((club): Story[] => {
		const won = before.filter(({ team }) => team === club).at(-1);
		const row = week.series.find(({ position }) => position === won?.position);
		const fact = recorded(week).find(
			({ position }) => position === won?.position,
		);
		if (!row || !fact) return [];
		const { position, opponent, score } = row;
		return [
			{
				class: "event",
				template: "eventFinalist",
				...{ position, day: fact.day, subject: club },
				event: seriesEvent(week, position),
				values: {
					...{ club, rival: opponent, competition },
					score: [...score],
				},
				importance: 2,
				link: toCompetition(competition),
				figure: seriesFigure(week, row),
			},
		];
	});
}

export const events: NewsSource = {
	facts: [
		"competition.drawn",
		"competition.stageFinished",
		"competition.seriesRecorded",
	],
	tell: (week) => {
		const won = new Set(finals(week).map(({ title }) => title.competition));
		return eventsOfWeek(week).flatMap((event): Story[] => {
			const { competition } = event;
			const isOver = won.has(competition);
			const state = stateOf(week, event, isOver);
			return [
				...(state
					? [
							{
								class: "event" as const,
								...state,
								values: { ...state.values, competition },
								event: eventOf.event(competition),
								importance: 2,
								link: toCompetition(competition),
							},
						]
					: []),
				...(isOver ? [] : reached(week, event)),
			];
		});
	},
};

export const qualified: NewsSource = {
	facts: ["competition.qualified", "competition.stageFinished"],
	tell: (week) => {
		const champions = new Set(
			finals(week).map(({ title }) =>
				JSON.stringify([title.competition, title.team]),
			),
		);
		const places = groupBy(week.facts("competition.qualified"), (fact) =>
			JSON.stringify([fact.from, fact.to]),
		);
		return [...places.values()].flatMap((facts): Story[] => {
			const [first] = facts;
			// The title of the only one that goes already tells it.
			const isTold = facts.every(({ from, team }) =>
				champions.has(JSON.stringify([from, team])),
			);
			if (!first || isTold) return [];
			const { from, to, position, day } = first;
			const clubs = ownFirst(
				facts.map(({ team }) => team),
				week.clubAt(position),
			);
			return [
				{
					class: "qualified",
					template: "qualified",
					...{ position, day },
					event: `qualified:${from}:${to}`,
					values: { competition: to, leagues: [from], clubs },
					importance: 1,
					link: toCompetition(to),
					figure: () => ({
						kind: "places",
						leagues: clubs.map((club) => ({ league: from, club })),
					}),
				},
			];
		});
	},
};
