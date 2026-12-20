import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";

type Player = RealSnapshot["seasonPlayers"][number];

function appearanceDates(snapshot: RealSnapshot) {
	const dates = new Map<string, string>();
	for (const game of snapshot.games)
		for (const { player } of game.lines)
			if (game.date > (dates.get(player) ?? "")) dates.set(player, game.date);
	return dates;
}

/** Redirects can merge season assignments across leagues. Keep the last
 * appearance, without changing historical game lines or tournament rosters. */
export function secondDivisionPlayers(
	snapshots: readonly RealSnapshot[],
	reserved: ReadonlySet<string>,
) {
	const taken = new Set([...reserved].map((id) => id.toLowerCase()));
	const latest = new Map<string, { player: Player; date: string }>();
	for (const snapshot of snapshots) {
		const dates = appearanceDates(snapshot);
		for (const player of snapshot.seasonPlayers) {
			const key = player.id.toLowerCase();
			if (taken.has(key)) continue;
			const date = dates.get(player.id) ?? "";
			const previous = latest.get(key);
			if (!previous || date > previous.date) latest.set(key, { player, date });
		}
	}
	return snapshots.map((snapshot) => ({
		...snapshot,
		seasonPlayers: snapshot.seasonPlayers.filter(
			(player) => latest.get(player.id.toLowerCase())?.player === player,
		),
	}));
}

/** Distinct wiki pages can share a handle. Reuse the opaque id for homonyms,
 * numbered if that is taken too. */
export function uniqueHandles(
	snapshots: readonly RealSnapshot[],
	top: ReadonlySet<string>,
) {
	const seen = new Set(top);
	return snapshots.map((snapshot) => ({
		...snapshot,
		seasonPlayers: snapshot.seasonPlayers.map((player) => {
			const name = freeHandle(player, seen);
			seen.add(name.toLowerCase());
			return { ...player, name };
		}),
	}));
}

function freeHandle(player: Player, seen: ReadonlySet<string>) {
	const free = (name: string) => !seen.has(name.toLowerCase());
	if (free(player.name)) return player.name;
	if (free(player.id)) return player.id;
	for (let i = 2; ; i++) {
		const suffix = `~${i}`;
		const name = player.id.slice(0, 64 - suffix.length) + suffix;
		if (free(name)) return name;
	}
}
