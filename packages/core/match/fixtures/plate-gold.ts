import { idiv, max, min } from "../../math/int";

/** What a plate of an outer tower pays from 11:00, minute by minute (26.1, #2270). */
const OUTER = [120, 110, 100, 90, 80] as const;

/**
 * Gold of a plate of a tower of `tier` at second `at`, written out apart from
 * the code it checks: 120 but for the outer ones, 80 from 15:00.
 */
export const plateWorth = (tier: number, at: number): number =>
	tier === 1 ? (OUTER[max(0, min(4, idiv(at, 60) - 11))] ?? 0) : 120;
