import type {
	CareerOverview,
	ScheduleView,
	StagesAheadView,
} from "@rift-legends/contracts";
import { isInternational } from "../../competition/names";
import type { SeasonOverview } from "../../competition/season";
import { isBracket } from "./home-phase";

// The event the career's home shows while the user's team is out of it (plan
// 14, I2d; #2241): the playoffs of its league or an international.

export type EventSlot = ScheduleView[number];
type Next = NonNullable<CareerOverview["next"]>;
type StageRow = SeasonOverview["competitions"][number]["stages"][number];
type StageRef = StagesAheadView[number];

/** Days before a series from which it takes the home. */
const NEAR = 7;

/** Whether the team's own series is far enough for an event to show. */
export const followsEvents = ({
	day,
	next,
	sacked,
}: Pick<CareerOverview, "day" | "next" | "sacked">) =>
	!sacked && day !== null && (!next || next.day - day >= NEAR);

/** The competitions whose events the home follows. */
export const followedIds = (
	{ competitions }: SeasonOverview,
	league: string | undefined,
) =>
	competitions
		.map(({ id }) => id)
		.filter((id) => id === league || isInternational(id));

interface Event {
	readonly competition: string;
	/** Its stages: also the tables of a split, which show elsewhere. */
	readonly stages: readonly StageRow[];
	/** The series it shows, in the order they are played. */
	readonly slots: readonly EventSlot[];
}

/** Each split of the league and each international, with its series. */
function eventsOf(
	season: SeasonOverview,
	league: string | undefined,
	slots: readonly EventSlot[],
): Event[] {
	return season.competitions
		.filter(({ id }) => followedIds(season, league).includes(id))
		.flatMap(({ id, stages }) => {
			const splits = new Set(stages.map(({ name }) => name?.split));
			return [...splits].map((split) => {
				const own = stages.filter(({ name }) => name?.split === split);
				const shown = new Set(
					own
						.filter((row) => isInternational(id) || isBracket(row))
						.map(({ stage }) => stage),
				);
				return {
					competition: id,
					stages: own,
					slots: slots
						.filter((slot) => slot.competition === id && shown.has(slot.stage))
						.sort((a, b) => a.day - b.day),
				};
			});
		});
}

const has = (event: Event, { competition, stage }: StageRef) =>
	event.competition === competition &&
	event.stages.some((row) => row.stage === stage);

const isPlayed = ({ status }: EventSlot) => status === "played";

/** The last series of an event that is over, if it gave a champion. */
function finalOf({ stages, slots }: Event) {
	const final = slots.at(-1);
	return final &&
		slots.every(isPlayed) &&
		stages.every(({ status }) => status === "finished") &&
		// A bracket that ends below, as the Road to MSI, has no champion.
		final.round?.kind !== "lowerFinal"
		? final
		: undefined;
}

/** What the home shows of an event the team is not in. */
export interface HomeEvent {
	readonly competition: string;
	/** Its next series or, once it is over, its final. */
	readonly slot: EventSlot;
	readonly over: boolean;
	readonly slots: readonly EventSlot[];
}

export function homeEvent({
	home: { team, day, next, recent },
	season,
	league,
	leagueOf,
	ahead,
	slots,
}: {
	home: Pick<CareerOverview, "team" | "day" | "next" | "recent">;
	season: SeasonOverview;
	league: string | undefined;
	leagueOf: (team: string) => string | undefined;
	/** The stages the team still has to play in. */
	ahead: StagesAheadView;
	/** The series of the competitions of `followedIds`. */
	slots: readonly EventSlot[];
}): HomeEvent | undefined {
	const today = day ?? 0;
	const events = eventsOf(season, league, slots).filter(
		(event) => !ahead.some((stage) => has(event, stage)),
	);
	/** The own league first, then the series with one of its teams. */
	const rank = ({ competition, teams }: EventSlot) => {
		if (competition === league) return 0;
		return teams.some((id) => id && leagueOf(id) === league) ? 1 : 2;
	};
	const upcoming = events
		.flatMap((event) =>
			event.slots
				.filter((slot) => !isPlayed(slot))
				.map((slot) => ({ event, slot })),
		)
		.sort((a, b) => a.slot.day - b.slot.day || rank(a.slot) - rank(b.slot));
	const view = (event: Event, slot: EventSlot, over: boolean) => ({
		competition: event.competition,
		slot,
		over,
		slots: event.slots,
	});
	const near = upcoming.find(
		({ event, slot }) => event.slots.some(isPlayed) || slot.day - today < NEAR,
	);
	if (near) return view(near.event, near.slot, false);
	// What the team has played since then is the news, not that champion.
	const lastOwn = recent[0]?.day ?? 0;
	const [ended] = events
		.flatMap((event) => {
			const slot = finalOf(event);
			return slot && slot.winner !== team && slot.day >= lastOwn
				? [{ event, slot }]
				: [];
		})
		.sort((a, b) => b.slot.day - a.slot.day);
	if (ended) return view(ended.event, ended.slot, true);
	const [far] = upcoming;
	return far && !next ? view(far.event, far.slot, false) : undefined;
}

/** When the team plays again, as far as is known. */
export type Comeback =
	| { readonly kind: "series"; readonly next: Next }
	/** In a stage it already has a place in, whose series are still to come. */
	| { readonly kind: "event"; readonly at: StageRef }
	/** What others play, or a split to come, can still give it a series. */
	| { readonly kind: "open" }
	| { readonly kind: "never" };

export function comeback({
	team,
	next,
	season,
	league,
	ahead,
	slots,
}: {
	team: string;
	next: Next | null;
	season: SeasonOverview;
	league: string | undefined;
	ahead: StagesAheadView;
	slots: readonly EventSlot[];
}): Comeback {
	const starts = ({ competition, stage }: StageRef) =>
		season.competitions
			.find(({ id }) => id === competition)
			?.stages.find((row) => row.stage === stage)?.startDay ?? 0;
	const at = ahead.find(
		(ref) =>
			!next ||
			(starts(ref) < next.day &&
				!(ref.competition === next.competition && ref.stage === next.stage)),
	);
	if (at) return { kind: "event", at };
	if (next) return { kind: "series", next };
	const splits = eventsOf(season, league, slots).filter(
		({ competition }) => competition === league,
	);
	/** Its place in the split may still take it to one of them. */
	const abroad = season.competitions.some(
		({ id, stages }) =>
			isInternational(id) && stages.some(({ status }) => status === "pending"),
	);
	const open = splits.some(({ stages, slots }) => {
		if (stages.every(({ status }) => status === "finished")) return false;
		return (
			stages.every(({ status }) => status === "pending") ||
			(abroad && slots.some(({ teams }) => teams.includes(team)))
		);
	});
	return { kind: open ? "open" : "never" };
}
