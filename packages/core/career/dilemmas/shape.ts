import type { BoardObjective } from "@rift-legends/contracts";

// The shape of a dilemma (plan 55 §5): what a row of the catalogue can say, all
// of it over closed lists. Shares are fixed point, 100 to the percent, of the
// club's transfer budget or of its wage cap.

/** Who the dilemma comes from. Never the same twice running, until a season without it (S2). */
export type Family =
	| "press"
	| "rumours"
	| "fans"
	| "board"
	| "squad"
	| "tournaments"
	| "staff"
	| "manager";

/**
 * Who asks, in the inbox or in the news (plan 56). Read from the catalogue, never
 * saved.
 */
export type Asker =
	"board" | "sponsor" | "staff" | "player" | "club" | "press" | "fans";

/** Whether it is answered in the manager's mail; if not, in the news. */
export const isMail = (asker: Asker) => asker !== "press" && asker !== "fans";

/** What two dilemmas may ask alike. Each rests for two decisions, a season at most (S2). */
export type Pattern = "bet" | "goal" | "fanTime" | "money" | "training";

/** When it lapses. */
export type Deadline =
	| "secondSeries"
	| "windowClose"
	/** The first one: whatever bets on it closes before its preview (P6). */
	| "nextSeries";

export type Target = Extract<BoardObjective, { kind: "placement" }>["target"];

/** What the board asks in a split, and the sizes that give it its meaning. */
export interface SplitObjective {
	readonly target: Target;
	/** Teams in the split's playoffs. */
	readonly playoffs: number;
	readonly teams: number;
}

/** What happened to the club. `day` is on the calendar of `ClubNow`. */
export type ClubEvent = {
	readonly day: number;
	/**
	 * The people it is about: one with an open request keeps it quiet (S6), and
	 * one who leaves the club later takes it with them (R6).
	 */
	readonly about?: readonly string[];
} & (
	| {
			readonly kind: "objectiveMet";
			readonly asked: SplitObjective;
			readonly placement: number;
	  }
	| { readonly kind: "objectiveMissed" | "preseason" }
);

export type Condition =
	"betterThanAsked" | "splitLeft" | "stepAbove" | "inDanger" | "wagesOverCap";

type TransferShare = {
	readonly kind: "transfers";
	readonly share: number;
	/** The current season unless it says so. */
	readonly season?: "next";
};

export type Effect =
	| TransferShare
	| {
			readonly kind: "wageCap";
			readonly share: number;
			readonly season?: "next";
			/** It goes back when the window between splits closes. */
			readonly until?: "splitWindow";
	  }
	/** One step of the objective of the next split. */
	| { readonly kind: "target"; readonly to: "up" | "down" }
	/** Raises the cap just to the wages, each dollar for `price` of transfers. */
	| {
			readonly kind: "fitWages";
			readonly upTo: number;
			readonly price: number;
			readonly spending: number;
	  };

/**
 * What the user can commit to, always for the whole club. `place` is the step
 * above what the board asks in the next split, and `offerRenewal` is about the
 * one person of its question.
 */
export interface Commitment {
	readonly kind:
		| "place"
		| "noSignings"
		| "signStarter"
		| "wagesUnderCap"
		| "offerRenewal";
}

/** An international of the season, the final of the next split or a series. */
export type BetOn = "qualify" | "final" | "nextSeries";

/** What an option leaves pending: a promise, or a bet with a fair stake (P5). */
type Later =
	| {
			readonly promise: Commitment;
			readonly kept?: readonly Effect[];
			readonly broken?: readonly Effect[];
	  }
	| { readonly bet: BetOn; readonly stake: TransferShare };

export interface Option {
	readonly id: string;
	readonly effects?: readonly Effect[];
	readonly later?: Later;
}

export interface Situation {
	readonly id: string;
	readonly family: Family;
	readonly asker: Asker;
	readonly pattern?: Pattern;
	/** 3 a title, a final or a crisis; 2 the usual; 1 only with nothing else. */
	readonly weight: 1 | 2 | 3;
	readonly when: {
		readonly event: ClubEvent["kind"];
		readonly all: readonly Condition[];
	};
	readonly until: Deadline;
	/** It comes back every season: the two of the Worlds final (S3). */
	readonly neverRests?: true;
	readonly options: readonly Option[];
}

/** The club when the pick is made: all that a row can read. */
export interface ClubNow {
	readonly id: string;
	readonly season: number;
	/** Days from a fixed date: they do not start over with the season. */
	readonly day: number;
	/** What the board gave for the season, which the shares are of. */
	readonly transferBudget: number;
	/** What is left of it, below which nothing can be paid. */
	readonly transfersLeft: number;
	readonly wageCap: number;
	/** The league's own cap, which the board's never goes over. */
	readonly leagueCap?: number;
	readonly wages: number;
	/** The objective of the next split, or `null` after the last. */
	readonly nextSplit: SplitObjective | null;
	/**
	 * The board's own word for a manager whose next bad season sacks them
	 * (`CareerBoard`, plan 52): never with the sacking off or in a first year.
	 */
	readonly inDanger: boolean;
	/** The last day of the windows to come, on the same calendar as `day`. */
	readonly windowCloses: {
		/** The one that is open, or else the next to open. */
		readonly next: number | null;
		/** The one between the splits of this season, until it closes. */
		readonly betweenSplits: number | null;
	};
	/** Fixed point. A bet without its odds is not offered. */
	readonly odds: Readonly<Partial<Record<BetOn, number>>>;
}
