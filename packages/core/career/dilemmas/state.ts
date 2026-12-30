import type { DilemmaFigures, Role } from "@rift-legends/contracts";
import type { Career } from "../career";
import type { MarketStep } from "../market-deals";
import { NOTHING_RESERVED, type Reserved, reserve } from "./caps";
import type { OfferedOption } from "./offer";
import type { PastDilemma } from "./pick";
import type { ClubEvent } from "./shape";

// What a career keeps of its decisions (plan 55, §5; #2087): what no fact of
// its file gives back. The money and the objectives they change are not here.

/** The question the user has not answered. */
export interface OpenDilemma {
	readonly id: string;
	readonly situation: string;
	/** The people it is about. */
	readonly about: readonly string[];
	/** Which of the three texts of its situation tells it (X2). */
	readonly text: number;
	/** What that text tells. */
	readonly figures?: DilemmaFigures;
	/** The objective of the split its options change or stake. */
	readonly objective?: string;
	readonly options: readonly OfferedOption[];
	/** Whether a series of the user's has started since. */
	readonly begun: boolean;
}

/** What an answer left pending until the career's facts settle it. */
export type Promised = NonNullable<OfferedOption["later"]> & {
	readonly dilemma: string;
	readonly situation: string;
	readonly season: number;
	readonly objective?: string;
	/** Whom it is about. */
	readonly person?: string;
	/** The last day of its window, on a calendar that does not start over. */
	readonly until?: number;
	/** The level of each starter as it was given: what a new one has to beat. */
	readonly bar?: Readonly<Partial<Record<Role, number>>>;
};

export interface DilemmaState {
	readonly open: OpenDilemma | null;
	/** What a question can still come from. */
	readonly events: readonly ClubEvent[];
	readonly promises: readonly Promised[];
	/** Those of this season and the last one, the oldest first. */
	readonly past: readonly (PastDilemma & { readonly id: string })[];
	/** The last text told of each situation. */
	readonly texts: Readonly<Record<string, number>>;
	/** What the decisions of each club move, or still can (R4). */
	readonly reserved: Readonly<Record<string, Reserved>>;
}

/** A career that has been asked nothing: its save does not even say so. */
export const NO_DILEMMAS: DilemmaState = {
	...{ open: null, events: [], promises: [], past: [] },
	...{ texts: {}, reserved: {} },
};

export const reservedOf = ({ reserved }: DilemmaState, team: string) =>
	reserved[team] ?? NOTHING_RESERVED;

/** `state` once `team` chose `option`, which leaves `promised` pending. */
export function withAnswer(
	state: DilemmaState,
	team: string,
	option: OfferedOption,
	promised: Promised | null,
): DilemmaState {
	return {
		...state,
		open: null,
		promises: promised ? [...state.promises, promised] : state.promises,
		reserved: {
			...state.reserved,
			[team]: reserve(reservedOf(state, team), option),
		},
	};
}

/** What was of the next season is of the one that opens (R4). */
export const nextReserved = ({ reserved }: DilemmaState) =>
	Object.fromEntries(
		Object.entries(reserved).map(([team, { next }]) => [
			team,
			{ ...NOTHING_RESERVED, this: next },
		]),
	);

/** One thing that may happen to the decisions of a career. */
export type Step = (career: Career) => MarketStep;

export const unchanged = (career: Career): MarketStep => ({
	career,
	facts: [],
});

export const withState = (
	career: Career,
	changes: Partial<DilemmaState>,
): Career => ({ ...career, dilemmas: { ...career.dilemmas, ...changes } });
