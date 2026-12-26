import type { Reserved } from "./caps";
import type { OfferedOption } from "./offer";
import type {
	ClubEvent,
	ClubNow,
	Commitment,
	Deadline,
	Situation,
} from "./shape";

/** A dilemma that already came up, whatever was answered. */
export interface PastDilemma extends Pick<Situation, "family" | "pattern"> {
	readonly situation: string;
	readonly season: number;
	readonly day: number;
}

export interface DilemmaInput {
	readonly seed: number;
	readonly club: ClubNow;
	readonly events: readonly ClubEvent[];
	readonly past: readonly PastDilemma[];
	readonly open: boolean;
	readonly reserved: Reserved;
	readonly promises: readonly Commitment["kind"][];
	readonly requests: readonly string[];
	readonly reachable: readonly Deadline[];
}

export interface PickedDilemma {
	readonly situation: Situation;
	readonly event: ClubEvent;
	readonly options: readonly OfferedOption[];
}

export function pickDilemma(
	_situations: readonly Situation[],
	_input: DilemmaInput,
): PickedDilemma | null {
	return null;
}
