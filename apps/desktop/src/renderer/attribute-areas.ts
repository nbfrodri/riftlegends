import type { PlayerAttribute } from "@rift-legends/contracts";

export const ATTRIBUTE_AREAS = [] as const;

export function areaAverage(
	_attributes: Readonly<Record<PlayerAttribute, number>>,
	_keys: readonly PlayerAttribute[],
): number {
	return Number.NaN;
}

export function areaAverages(
	_attributes: Readonly<Record<PlayerAttribute, number>>,
): { area: string; value: number }[] {
	return [];
}
