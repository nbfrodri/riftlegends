import type { Money } from "@rift-legends/contracts";
import type { Fixed } from "../math/fixed";

export interface FansClub {
	readonly team: string;
	readonly fans: Money;
	readonly placement: number;
	readonly honours: Fixed;
	readonly squad: Fixed;
}

export function yearlyFans(
	_tariffs: readonly Money[],
	_clubs: readonly FansClub[],
): { team: string; fans: Money; parts: Record<string, number> }[] {
	return [];
}
