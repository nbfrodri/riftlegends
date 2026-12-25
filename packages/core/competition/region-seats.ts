import type { Competition, CoreError } from "@rift-legends/contracts";
import {
	type AwardRule,
	type IncomingPlace,
	type StageGraph,
	type StageNode,
	type StageRef,
	selectedPlaces,
	stageKey,
} from "./stage-model";
import type { Standings } from "./standings";

// The seats of an event that follow the final table of an earlier one (plan
// 12: extra Worlds places from the MSI, the MSI's bye from First Stand). The
// format names every seat with the leagues in a reference order; the result
// puts the best leagues first, and each one takes the seats of the league it
// replaces.

/** Final tables by stage: the season's outcomes, or what the facts tell. */
type Results = ReadonlyMap<
	string,
	{ readonly standings?: Pick<Standings, "rows"> }
>;
type Awards = ReadonlyMap<string, readonly AwardRule[]>;

interface Leader {
	readonly league: string;
	/** Its best team in the table, if it has any. */
	readonly team?: string;
	/** The champion of the event that gives the seats, if it is of this league. */
	readonly champion?: string;
}

/** The places of each league by its rules, one more for each of `extra`. */
function placesOf(
	awards: Awards | undefined,
	extra: readonly string[] = [],
): IncomingPlace[] {
	const places = [...(awards ?? [])].flatMap(([league, rules]) => {
		const count =
			rules.reduce((sum, { slot }) => sum + slot.count, 0) +
			(extra.includes(league) ? 1 : 0);
		return Array.from({ length: count }, (_, index) => ({
			league,
			place: index + 1,
		}));
	});
	// Stable tie order is the season's competition order, like the RNG indexes.
	return places.sort((a, b) => a.place - b.place);
}

/** The seats of `seating` as its format names them, or why they do not fit. */
export function referenceSeats(
	{ id, seating }: Competition,
	awards: Awards | undefined,
	nodes: ReadonlyMap<string, StageNode>,
): { seats: IncomingPlace[] } | { error: CoreError } {
	const seats = placesOf(
		awards,
		seating?.extraPlace ? seating.leagues.slice(0, seating.leaders) : [],
	);
	const fits =
		!seating ||
		(nodes.has(stageKey(seating)) &&
			seating.leagues.length === (awards?.size ?? 0) &&
			seating.leagues.every((league) => awards?.has(league)));
	if (fits) return { seats };
	return {
		error: {
			code: "slots-mismatch",
			params: {
				competition: id,
				actual: placesOf(awards).length,
				expected: seats.length,
			},
		},
	};
}

const sizeOf = (places: readonly IncomingPlace[], league: string) =>
	places.filter((entry) => entry.league === league).length;

/**
 * The leagues the result puts first: that of the best team, then that of the
 * best team of another league, and so on. When the result gives no place more,
 * a league with fewer teams than a leading seat asks for leaves it to the next
 * one. Undefined until the stage ends.
 */
function leadersAt(
	{ seatings, awards, teams }: StageGraph,
	event: string,
	results: Results,
): Leader[] | undefined {
	const seating = seatings?.get(event);
	const table = seating && results.get(stageKey(seating))?.standings;
	if (!table) return undefined;
	const { leagues, leaders, extraPlace } = seating;
	const found = new Map<string, Leader>();
	for (const { team, rank } of [...table.rows].sort(
		(a, b) => a.rank - b.rank,
	)) {
		const league = teams.get(team)?.competition;
		if (league && leagues.includes(league) && !found.has(league))
			found.set(league, {
				league,
				team,
				...(rank === 1 && { champion: team }),
			});
	}
	// Without enough leagues in the table, the reference order goes on.
	for (const league of leagues)
		if (!found.has(league)) found.set(league, { league });
	const places = placesOf(awards.get(event));
	const fills = ({ league }: Leader) =>
		extraPlace ||
		leagues
			.slice(0, leaders)
			.every((seat) => sizeOf(places, league) >= sizeOf(places, seat));
	return [...found.values()].filter(fills).slice(0, leaders);
}

export type LeagueRule = AwardRule & { readonly champion?: string };

/** `rules` with one more place in the last of them, `champion` its first owner. */
export function withExtraPlace(
	rules: readonly AwardRule[],
	champion?: string,
): readonly LeagueRule[] {
	const last = rules.at(-1);
	if (!last) return rules;
	const { slot } = last;
	return [
		...rules.slice(0, -1),
		{
			...last,
			slot: { ...slot, count: slot.count + 1 },
			...(champion && { champion }),
		},
	];
}

/** The rules that give the places of `league` at `event`, with its extra one once won. */
export function leagueRules(
	graph: StageGraph,
	event: string,
	league: string,
	results: Results,
): readonly LeagueRule[] {
	const rules = graph.awards.get(event)?.get(league) ?? [];
	if (!graph.seatings?.get(event)?.extraPlace) return rules;
	const leader = leadersAt(graph, event, results)?.find(
		(entry) => entry.league === league,
	);
	return leader ? withExtraPlace(rules, leader.champion) : rules;
}

/** Who won an extra place: the champion, or the best team of the next league. */
const winnerOf = ({ team, champion }: Leader) => ({
	...(team && { team }),
	champion: champion !== undefined,
});

/**
 * The extra place `league` can still win at `event` (without `won`) or has
 * won, and in which event (`by`). Undefined if there is none for it.
 */
export function extraPlaceOf(
	graph: StageGraph,
	event: string,
	league: string,
	results: Results,
) {
	const seating = graph.seatings?.get(event);
	if (!seating?.extraPlace || !seating.leagues.includes(league))
		return undefined;
	const by = seating.competition;
	const leaders = leadersAt(graph, event, results);
	if (!leaders) return { by };
	const leader = leaders.find((entry) => entry.league === league);
	return leader && { by, won: winnerOf(leader) };
}

/**
 * The leagues with an extra place at `event`, the champion's first, and how
 * many each one has with it. Undefined until the result is known.
 */
export function extraPlaces(
	graph: StageGraph,
	event: string,
	results: Results,
) {
	const seating = graph.seatings?.get(event);
	const leaders = seating?.extraPlace && leadersAt(graph, event, results);
	if (!leaders) return undefined;
	const { places } = eventPlaces(graph, event, results);
	return {
		by: seating.competition,
		leagues: leaders.map((leader) => ({
			league: leader.league,
			...winnerOf(leader),
			places: sizeOf(places, leader.league),
		})),
	};
}

/**
 * The places each league has at `event`. While the result that gives the extra
 * ones is not known, only the fixed ones, and `decided` is false.
 */
export function eventPlaces(
	graph: StageGraph,
	event: string,
	results: Results,
): { readonly places: readonly IncomingPlace[]; readonly decided: boolean } {
	if (!graph.seatings?.get(event)?.extraPlace)
		return { places: graph.incoming.get(event) ?? [], decided: true };
	const leaders = leadersAt(graph, event, results);
	return {
		places: placesOf(
			graph.awards.get(event),
			leaders?.map(({ league }) => league),
		),
		decided: leaders !== undefined,
	};
}

const seatKey = ({ league, place }: IncomingPlace) =>
	JSON.stringify([league, place]);

/**
 * Who sits in each seat of the reference order. A league takes the seats of
 * the one it replaces, its last team the last of them; the seats a smaller
 * league leaves go, in order, to the next teams of the one that has more.
 */
function seatMap(
	reference: readonly string[],
	order: readonly string[],
	seats: readonly IncomingPlace[],
	places: readonly IncomingPlace[],
) {
	const taken = new Map<string, IncomingPlace>();
	const empty: IncomingPlace[] = [];
	const spare: IncomingPlace[] = [];
	for (const [index, seat] of reference.entries()) {
		const league = order[index] as string;
		const own = sizeOf(places, league);
		const size = sizeOf(seats, seat);
		for (let place = 1; place <= size; place++) {
			const from = { league: seat, place };
			if (place > own) empty.push(from);
			else
				taken.set(seatKey(from), {
					league,
					place: place === size ? own : place,
				});
		}
		for (let place = size; place < own; place++) spare.push({ league, place });
	}
	for (const [index, seat] of empty.entries())
		taken.set(seatKey(seat), spare[index] as IncomingPlace);
	return taken;
}

type QualifiedSource = Parameters<typeof selectedPlaces>[2];

/** The places a stage takes from `source`, or the stage that decides them. */
export function enteringPlaces(
	graph: StageGraph,
	node: StageNode,
	source: QualifiedSource,
	results: Results,
): { places: readonly IncomingPlace[] } | { pending: StageRef } {
	const event = node.ref.competition;
	const seats = selectedPlaces(graph, node, source) ?? [];
	const seating = graph.seatings?.get(event);
	if (!seating) return { places: seats };
	const { competition, stage, leagues } = seating;
	const leaders = leadersAt(graph, event, results);
	if (!leaders) return { pending: { competition, stage } };
	const first = leaders.map(({ league }) => league);
	const taken = seatMap(
		leagues,
		[...first, ...leagues.filter((league) => !first.includes(league))],
		graph.incoming.get(event) ?? [],
		eventPlaces(graph, event, results).places,
	);
	return {
		places: seats.map((seat) => taken.get(seatKey(seat)) as IncomingPlace),
	};
}
