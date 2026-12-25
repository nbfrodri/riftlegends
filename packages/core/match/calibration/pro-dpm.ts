import { ROLES, type Role } from "@rift-legends/contracts";
import type { ChampionKind } from "../champion-kind";

export interface DpmLine {
	readonly kind: ChampionKind | null;
	readonly dpm: number;
}
type ByRole<T> = Readonly<Record<Role, T>>;
const none = <T>() =>
	Object.fromEntries(ROLES.map((role) => [role, []])) as unknown as ByRole<T>;

export const dpmLines = () => none<readonly DpmLine[]>();
export const poolKinds = () => none<readonly (ChampionKind | null)[]>();
export const weightedDpm = (
	_lines: readonly DpmLine[],
	_mix: readonly (ChampionKind | null)[],
): readonly [number, number, number] => [0, 0, 0];
export const poolDpm = () => none<readonly [number, number, number]>();
