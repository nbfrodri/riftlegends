import type { CargoRow } from "./client.ts";

interface Candidate {
	id: string;
	birthDate: string;
	lastYear: number;
	events: number;
	years: number[];
	finals: CargoRow[];
	team?: string;
	role?: string;
	occupied?: "staff" | "roster";
}
export function legendDecision(
	_p: Candidate,
	_season: number,
	_exception?: { action: string; reason: string },
) {
	return { status: "", points: 0 };
}
export function primeOf<
	T extends { year: number; games: number; level: number },
>(_years: T[]): T | undefined {
	return undefined;
}
export function leagueId(_name: string): string | undefined {
	return undefined;
}
export function legendPool(
	_picks: Map<number, string[]>,
	_prime: number,
	_last: number,
	_season: number,
	_known: Set<string>,
) {
	return { mastery: [] as { champion: string; value: number }[] };
}
export function parseLegends(_text: string) {
	return {
		players: [] as {
			handle: string;
			primeYear: number;
			lastYear: number;
			games: number;
			mastery: unknown[];
		}[],
		checklist: {},
	};
}
export function rateSeason(
	_base: CargoRow[],
	_stats: CargoRow[],
	_id: string,
	_year: number,
	_career: number,
):
	| { attributes: { farming: number }; estimated: string[]; league: string }
	| undefined {
	return undefined;
}
