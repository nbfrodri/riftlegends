import type { AiContent, Role } from "@rift-legends/contracts";
import type { Tier } from "./tiers";

type Champions = AiContent["champions"];
type ByRole<T> = Readonly<Record<Role, ReadonlyMap<string, T>>>;

export interface MetaState {
	readonly patch: number;
	readonly power: ByRole<number>;
}

export function patchZero(_champions: Champions): MetaState {
	throw new Error("Not implemented");
}

export function metaTiers(
	_meta: MetaState,
	_champions: Champions,
): ByRole<Tier> {
	throw new Error("Not implemented");
}
