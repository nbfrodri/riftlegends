import {
	type AvailabilityInput,
	availability,
} from "../draft-rules/availability";

const opened = new WeakMap<
	readonly string[],
	WeakMap<AvailabilityInput["previous"], Map<string, readonly string[]>>
>();

/**
 * What is open to a team whatever the picks are; the picks only take from it.
 * The same pool, games and bans give the same list, so each game reads it
 * once per team and set of bans.
 */
export function openTo(
	input: AvailabilityInput,
	team: string,
): readonly string[] {
	let byGames = opened.get(input.pool);
	if (!byGames) {
		byGames = new WeakMap();
		opened.set(input.pool, byGames);
	}
	let byKey = byGames.get(input.previous);
	if (!byKey) {
		byKey = new Map();
		byGames.set(input.previous, byKey);
	}
	const key = JSON.stringify([team, input.fearless, input.bans]);
	let open = byKey.get(key);
	if (!open) {
		const lock = new Set(
			availability({ ...input, picks: {} }, team)
				.filter((entry) => entry.status !== "free")
				.map((entry) => entry.champion),
		);
		open = input.pool.filter((id) => !lock.has(id));
		byKey.set(key, open);
	}
	return open;
}
