import type { ContentSet } from "@rift-legends/contracts";
import type { SeasonContent, SeasonSession } from "../competition/handlers";
import type { Outcome } from "../server/dispatcher";

// The career module (plan 13, P1): one state and one position that compose the
// season, and in Phase 6 the market, the staff and the finances.

/** What the host gives a career before it exists. */
export interface CareerSetup {
	/** Version of the app, for `career.created`. */
	readonly gameVersion: string;
	/** Version of the career's tables, for `career.created`. */
	readonly schemaVersion: number;
	/** The packaged content sets, loaded when a career copies one. */
	readonly content: Readonly<Record<ContentSet, () => SeasonContent>>;
}

export interface CareerVersions {
	readonly game: string;
	readonly content: number;
	readonly sim: number;
	readonly schema: number;
}

export interface Career {
	readonly team: string;
	readonly versions: CareerVersions;
	/** The career's own copy of the content: later loads never change it. */
	readonly content: SeasonContent;
	readonly season: SeasonSession;
}

export interface CareerState {
	readonly setup: CareerSetup;
	/** Absent until `career.create`. */
	readonly career?: Career;
}

export const careerStateWith = (setup: CareerSetup): CareerState => ({
	setup,
});

export function createCareer(
	_state: CareerState,
	_payload: { team: string; content: ContentSet; seed: number },
): Outcome<CareerState> {
	throw new Error("Not implemented (#728)");
}
