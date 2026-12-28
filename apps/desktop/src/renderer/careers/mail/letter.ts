import type { MoneyRange } from "@rift-legends/contracts";
import type { CardKind, CardPerson } from "../../database/card/person-photo";
import type { Cast } from "../news/news-data";

// What the screen of the mail draws of a message, whatever its kind (#2123):
// faces, crests, one figure and where it is answered.

export interface Someone {
	readonly person: CardPerson;
	readonly kind: CardKind;
}

/** How a message ended: well, badly, for lack of an answer or otherwise. */
export type Ending = "good" | "bad" | "late" | "other";

interface Outcome {
	readonly end: Ending;
	readonly text: string;
}

export interface Letter {
	readonly title: string;
	readonly detail?: string | undefined;
	/** The club the user managed; none if they had no club. */
	readonly team: string | null;
	/** Whom it is about. */
	readonly people: readonly Someone[];
	/**
	 * The clubs on the other side; with several, what each one pays and, once
	 * over, how it ended.
	 */
	readonly clubs: readonly {
		readonly club: string;
		readonly amount?: string;
		readonly outcome?: Outcome;
	}[];
	readonly figure?: { readonly value: string; readonly what: string };
	/** What is normal for that figure. */
	readonly normal?: { readonly range: MoneyRange; readonly amount: number };
	/** None if it is over with several clubs, each in its way. */
	readonly outcome?: Outcome | undefined;
	/** What answers it or tells more; without `open`, not now. */
	readonly action?: {
		readonly label: string;
		readonly open: ((trigger: HTMLElement) => void) | undefined;
	};
}

/** Someone in the jersey of `team`, or of their club of today. */
export const someone =
	(cast: Cast, team?: string | null) =>
	(id: string): Someone => ({
		person: cast.person(id, team),
		kind: cast.isStaff(id) ? "staff" : "player",
	});

/** Neither about anybody nor from another club: its picture is the crest. */
export const isOfClub = ({ people, clubs }: Letter) =>
	people.length + clubs.length === 0;

/** Two names say who; more of them go under a title with how many they are. */
export const isCrowd = (people: readonly unknown[]) => people.length > 2;
