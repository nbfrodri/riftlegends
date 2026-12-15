import type { MatchEvent, Role, Side } from "@rift-legends/contracts";

// K72 of one game (#1535): the gank kills as the pros count them, and those
// that are the only death of their moment.

/** Deaths 15 s or less apart are one moment, as in the pro digest (E0). */
const MOMENT_GAP = 15;
/** 14:00, in seconds of the game. */
const FOURTEEN = 14 * 60;

type Kill = MatchEvent["kills"][number];

/**
 * A gank kill as the pros count it (K65's timelines): before 14:00, in a
 * lane, of a laner, with the killer's jungler as killer or assistant, of any
 * kind of play.
 */
export function isGank(
	e: MatchEvent,
	k: Kill,
	second: number,
	roles: ReadonlyMap<string, Role>,
	sides: ReadonlyMap<string, Side>,
) {
	if (second >= FOURTEEN || !e.zone.startsWith("lane-")) return false;
	if (roles.get(k.victim) === "jungle") return false;
	const victim = sides.get(k.victim);
	return [k.killer, ...k.assists].some(
		(id) => sides.get(id) !== victim && roles.get(id) === "jungle",
	);
}

/** K72 of one game (#1535): its gank kills as the pros count them, and those alone in their moment. */
export function loneGanksOf(
	events: readonly MatchEvent[],
	roles: ReadonlyMap<string, Role>,
	sides: ReadonlyMap<string, Side>,
) {
	const deaths = events
		.flatMap((e) =>
			e.kills.map((k) => {
				const second = (e.minute - 1) * 60 + e.second + (k.fightSecond ?? 0);
				return { second, gank: isGank(e, k, second, roles, sides) };
			}),
		)
		.sort((a, b) => a.second - b.second);
	let proGankKills = 0;
	let loneGankKills = 0;
	deaths.forEach((death, i) => {
		if (!death.gank) return;
		proGankKills++;
		const before = deaths[i - 1];
		const after = deaths[i + 1];
		const near = (other?: { second: number }) =>
			other !== undefined &&
			(other.second - death.second) ** 2 <= MOMENT_GAP ** 2;
		if (!near(before) && !near(after)) loneGankKills++;
	});
	return { proGankKills, loneGankKills };
}

/** K72's row of the report: the sample's share against the pros' (in bp). */
export function loneGanksLine(
	lone: number,
	kills: number,
	proBp: number,
): string[] {
	const share = kills > 0 ? ((lone * 100) / kills).toFixed(1) : "0.0";
	return [
		"K72 gank kills alone in their moment, % (as the pros count them)",
		share,
		(proBp / 100).toFixed(1),
	];
}
