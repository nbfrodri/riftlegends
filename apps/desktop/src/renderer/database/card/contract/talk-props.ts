import type { StaffPost } from "@rift-legends/contracts";
import type { CoreFact } from "../../../../shared/bridge";
import type { SeasonCommand } from "../../../careers/season-command";
import type { Words } from "./action-state";
import type { ContractFile } from "./contract-data";
import type { TalkWords } from "./talk-text";

export type FormStart =
	| "offer"
	| "clause"
	/** The director's hand-over, with the post offered to the staff. */
	| { readonly post: StaffPost | undefined };

/** What each kind of talk is drawn and answered with (#1620). */
export interface TalkProps<T> {
	readonly talk: T;
	/** As the talk tells it, for the wheel. */
	readonly file: ContractFile;
	/** As it is, with the user's club. */
	readonly own: ContractFile;
	readonly titleId: string;
	readonly session: number;
	readonly words: TalkWords;
	/** To say why something cannot be done. */
	readonly stateWords: Words;
	/** Opens the form of an offer, or of the clause. */
	readonly offer: (start: FormStart) => void;
	/** An answer is on its way, or was already given. */
	readonly off: boolean;
	/** Sends it and tells what came of it. */
	readonly answer: (
		command: SeasonCommand,
		say: (facts: readonly CoreFact[]) => string,
	) => void;
}
