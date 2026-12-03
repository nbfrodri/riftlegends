import { createContext, type ReactNode, use } from "react";
import { gameDate } from "../game-date";

// The career the screens below are in (plan 14): its core session and its
// date, which ages count from (K3).

interface CareerSession {
	readonly session: number;
	/** The career's date, `YYYY-MM-DD`. */
	readonly date: string;
}

const CareerContext = createContext<CareerSession | null>(null);

export function CareerSessionProvider({
	children,
	...career
}: CareerSession & { children: ReactNode }) {
	return <CareerContext value={career}>{children}</CareerContext>;
}

/** The game date: the career's inside one, the fixed one outside. */
export const useGameDate = () => use(CareerContext)?.date ?? gameDate;
