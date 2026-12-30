import {
	NEWS_VARIANTS,
	type NewsClass,
	type NewsFigure,
	type NewsItem,
	type NewsTemplate,
	type NewsValues,
} from "@rift-legends/contracts";
import type { NewsFact, NewsWeek } from "./read";

export type PlayerId = NonNullable<NewsValues["player"]>;

/** What a source tells of a fact; the rest of the item follows from it. */
export interface Story
	extends Pick<NewsItem, "importance" | "day" | "link" | "values"> {
	readonly class: NewsClass;
	readonly template: NewsTemplate;
	/** The fact it hangs from (N1). */
	readonly position: number;
	/** Who of it, when its fact tells of several. */
	readonly subject?: string;
	/** What happened: only the best story of each event is told (N3). */
	readonly event: string;
	/** What the screen draws, worked out only for the stories that are told. */
	readonly figure?: () => NewsFigure | null;
	/** About the user even if it names no club of theirs. */
	readonly own?: true;
}

/** A class of news: the facts it reads and what it tells of them. */
export interface NewsSource {
	readonly facts: readonly NewsFact["type"][];
	readonly tell: (week: NewsWeek) => Story[];
}

/** The events that several stories can tell. */
export const eventOf = {
	title: (competition: string) => `title:${competition}`,
	/** How an international goes in a week. */
	event: (competition: string) => `event:${competition}`,
	person: (id: string) => `person:${id}`,
	bench: (team: string) => `bench:${team}`,
};

export const toCompetition = (competition: string) =>
	({ to: "competition", competition }) as const;

/** `clubs`, the user's first (plan 22; #2234). */
export const ownFirst = (clubs: readonly string[], own: string | null) =>
	[...clubs].sort((a, b) => Number(b === own) - Number(a === own));

export const toPlayer = (player: PlayerId) =>
	({ to: "player", player }) as const;

export const toTeam = (team: string) => ({ to: "team", team }) as const;

function peopleOf(values: NewsValues): NewsItem["people"] {
	const { player, staff, manager, hired, players = [] } = values;
	const people = [
		...(player ? [{ kind: "player" as const, id: player }] : []),
		...(staff ? [{ kind: "staff" as const, id: staff }] : []),
		...[manager, hired].flatMap((known) =>
			known ? [{ kind: "manager" as const, id: known.id }] : [],
		),
	];
	const others = players.filter((id) => id !== player);
	return [...people, ...others.map((id) => ({ kind: "player" as const, id }))];
}

function closenessOf(
	week: NewsWeek,
	{ own, position, values }: Story,
	clubs: readonly string[],
): NewsItem["closeness"] {
	if (own) return "own";
	const club = week.clubAt(position);
	if (club === null) return "world";
	if (clubs.includes(club)) return "own";
	const leagueOf = (team: string) => week.graph.teams.get(team)?.competition;
	const league = leagueOf(club);
	const about = [
		...clubs.map(leagueOf),
		values.competition,
		...(values.leagues ?? []),
	];
	return about.includes(league) ? "league" : "world";
}

/** The item of `story`, still without what only its page draws. */
export function itemOf(week: NewsWeek, story: Story): NewsItem {
	const { template, position, subject, values, importance, day, link } = story;
	const { club, rival, clubs: others = [] } = values;
	const named = [club, rival, ...others].filter((id) => id !== undefined);
	const clubs = [...new Set(named)];
	return {
		id: [story.class, position, ...(subject ? [subject] : [])].join(":"),
		class: story.class,
		template,
		variant: position % NEWS_VARIANTS,
		values,
		figure: null,
		people: peopleOf(values),
		clubs,
		fives: [],
		importance,
		closeness: closenessOf(week, story, clubs),
		day,
		link,
	};
}
