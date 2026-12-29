import { max } from "../../math/int";
import { pick } from "../../rng/helpers";
import { SCOPES } from "../../rng/scopes";
import { deriveSeed, idWords } from "../../rng/seeds";
import { createRng } from "../../rng/streams";
import { type Reserved, reserve, withinCaps } from "./caps";
import { CONDITIONS } from "./conditions";
import { type OfferedOption, offerOption } from "./offer";
import type {
	ClubEvent,
	ClubNow,
	Commitment,
	Deadline,
	Situation,
} from "./shape";

// Which dilemma a club gets, if any (plan 55 §2). Pure: it opens nothing, saves
// nothing and applies nothing. The dice only break a tie, with their own stream
// of the seed, the day and the club, so a career read again picks the same.

const DAYS_APART = 7;
/** An event counts in its week and in the next one. */
const EVENT_DAYS = 14;
const MOST_A_SEASON = 10;
/** The last one of a season is only for what matters most. */
const TOP_WEIGHT = 3;
const PATTERN_REST = 2;
const FEWEST_OPTIONS = 2;
const MOST_PROMISES = 2;

/** A dilemma that already came up, whatever was answered. */
export interface PastDilemma extends Pick<Situation, "family" | "pattern"> {
	readonly situation: string;
	readonly season: number;
	/** On the calendar of `ClubNow`. */
	readonly day: number;
}

export interface DilemmaInput {
	readonly seed: number;
	readonly club: ClubNow;
	readonly events: readonly ClubEvent[];
	/** The oldest first. Only this season's and the previous one's are read. */
	readonly past: readonly PastDilemma[];
	/** Whether one still waits for its answer. */
	readonly open: boolean;
	readonly reserved: Reserved;
	/** The promises and bets not yet settled. */
	readonly promises: readonly (Commitment["kind"] | "bet")[];
	/** The people whose request waits for an answer. */
	readonly requests: readonly string[];
	/** Those the club can make no other offer to in this window. */
	readonly outOfRounds: readonly string[];
	/** The deadlines that leave the user a stop to see it before (S7). */
	readonly reachable: readonly Deadline[];
}

export interface PickedDilemma {
	readonly situation: Situation;
	readonly event: ClubEvent;
	/** Those possible, with their figures. */
	readonly options: readonly OfferedOption[];
}

/** The promises that cannot stand together. */
const OPPOSITE: Readonly<
	Partial<Record<Commitment["kind"], Commitment["kind"]>>
> = {
	noSignings: "signStarter",
	signStarter: "noSignings",
};

/** Against an open promise, or the same word again, which would cost nothing. */
function clashes(option: OfferedOption, promises: DilemmaInput["promises"]) {
	const on = option.later?.on;
	if (!on || on.kind === "bet") return false;
	const opposite = OPPOSITE[on.kind];
	return promises.some((kind) => kind === on.kind || kind === opposite);
}

/** Whether its turn has come: the year's room, family, pattern and rest (S2, S3). */
function rested(
	{ id, family, pattern, weight, neverRests }: Situation,
	{ past, club: { season } }: DilemmaInput,
) {
	// A whole season without it ends any rest, so no club is ever locked out.
	const recent = past.filter((one) => one.season >= season - 1);
	const room = weight === TOP_WEIGHT ? MOST_A_SEASON : MOST_A_SEASON - 1;
	return (
		recent.filter((one) => one.season === season).length < room &&
		recent.at(-1)?.family !== family &&
		(!pattern ||
			recent.slice(-PATTERN_REST).every((one) => one.pattern !== pattern)) &&
		(neverRests || recent.every((one) => one.situation !== id))
	);
}

/** Whether there is room for what one of its options leaves pending (P4). */
const fitsPromise = ({ options }: Situation, { promises }: DilemmaInput) =>
	promises.length < MOST_PROMISES || options.every(({ later }) => !later);

/** A renewal is for one person, whom the event names, with a round left. */
function canOffer(
	{ later }: OfferedOption,
	{ about = [] }: ClubEvent,
	{ outOfRounds }: DilemmaInput,
) {
	if (later?.on.kind !== "offerRenewal") return true;
	const [person, ...others] = about;
	return (
		person !== undefined && !others.length && !outOfRounds.includes(person)
	);
}

/** Whether something can still come from `event` on the calendar's `day`. */
export function isRecent(event: ClubEvent, day: number) {
	const age = day - event.day;
	return age >= 0 && age < EVENT_DAYS;
}

function brings(
	{ when }: Situation,
	event: ClubEvent,
	{ club, requests }: DilemmaInput,
) {
	return (
		event.kind === when.event &&
		isRecent(event, club.day) &&
		!event.about?.some((person) => requests.includes(person)) &&
		when.all.every((condition) => CONDITIONS[condition](club, event))
	);
}

function optionsOf(
	{ options }: Situation,
	event: ClubEvent,
	input: DilemmaInput,
) {
	const { club, reserved, promises } = input;
	return options.flatMap((raw) => {
		const option = offerOption(raw, club);
		return option &&
			!clashes(option, promises) &&
			canOffer(option, event, input) &&
			withinCaps(reserve(reserved, option))
			? [option]
			: [];
	});
}

/** Tells the candidates of a day apart, whatever the order of the lists. */
const keyOf = ({ situation, event }: PickedDilemma) =>
	[situation.id, event.day, ...(event.about ?? [])].join("/");

/** None open, and a week since the last (S2). */
function mayOpen({ open, past, club }: DilemmaInput) {
	const last = past.at(-1);
	return !open && (!last || club.day - last.day >= DAYS_APART);
}

/** The most important dilemma of `situations` that `input` allows now. */
export function pickDilemma(
	situations: readonly Situation[],
	input: DilemmaInput,
): PickedDilemma | null {
	if (!mayOpen(input)) return null;
	const candidates = situations
		.filter(
			(situation) =>
				input.reachable.includes(situation.until) &&
				fitsPromise(situation, input) &&
				rested(situation, input),
		)
		.flatMap((situation) =>
			input.events
				.filter((event) => brings(situation, event, input))
				.map((event) => ({
					situation,
					event,
					options: optionsOf(situation, event, input),
				})),
		)
		.filter(({ options }) => options.length >= FEWEST_OPTIONS);
	if (candidates.length === 0) return null;
	const top = candidates
		.map(({ situation }) => situation.weight)
		.reduce(max, 0);
	const tied = candidates
		.filter(({ situation }) => situation.weight === top)
		.sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1));
	const { seed, club } = input;
	return pick(
		createRng(deriveSeed(seed, SCOPES.dilemmas, club.day, ...idWords(club.id))),
		tied,
	);
}
