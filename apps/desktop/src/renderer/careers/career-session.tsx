import type { ContentSet } from "@rift-legends/contracts";
import { createContext, type ReactNode, use } from "react";
import { appContent } from "../content-set";
import { gameDate } from "../game-date";

// The career the screens below are in (plan 14): its core session, its date,
// which ages count from (K3), and the content set it copied, which its
// screens read (K2).

interface CareerSession {
	readonly session: number;
	/** The career's date, `YYYY-MM-DD`. */
	readonly date: string;
	/** The year of the season in play: from November, the one after its date's. */
	readonly year: number;
	/** The set the career copied; its session answers with that copy. */
	readonly content: ContentSet;
}

const CareerContext = createContext<CareerSession | null>(null);

export function CareerSessionProvider({
	children,
	...career
}: CareerSession & { children: ReactNode }) {
	return <CareerContext value={career}>{children}</CareerContext>;
}

/** The career the screen is in; `null` outside one. */
export const useCareerSession = () => use(CareerContext);

/** The game date: the career's inside one, the fixed one outside. */
export const useGameDate = () => use(CareerContext)?.date ?? gameDate;

/** The season in play, which contracts and deadlines count from; not the date's year. */
export const useSeasonYear = () => use(CareerContext)?.year;

/** The content set: the career's copy inside one, the app's outside. */
export const useContentSet = () => use(CareerContext)?.content ?? appContent();
