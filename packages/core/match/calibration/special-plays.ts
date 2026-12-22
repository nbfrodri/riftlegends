import type { MatchEvent, Role } from "@rift-legends/contracts";

/** The special plays of K23–K27 in one game. */
export function playsOf(
	events: readonly MatchEvent[],
	roles: ReadonlyMap<string, Role>,
) {
	const allKills = events.flatMap((e) => e.kills);
	const firstKill = events.find((e) => e.kills.length > 0);
	const opening = allKills.find((k) => k.firstBlood);
	return {
		/** Minute of the opening kill, and whether it had assistants. */
		firstBloodMinute: firstKill?.minute ?? null,
		firstBloodAssisted: (opening?.assists.length ?? 0) > 0,
		unassisted: allKills.filter(
			({ killer, assists }) =>
				assists.length === 0 &&
				(roles.get(killer) === "top" || roles.get(killer) === "mid"),
		).length,
		shutdowns: allKills.filter((k) => k.shutdown).length,
		shutdownGold: allKills.reduce((sum, k) => sum + (k.shutdown ?? 0), 0),
		aces: allKills.filter((k) => k.ace).length,
		topSpree: allKills.reduce(
			(top, k) => ((k.spree ?? 0) > top ? (k.spree ?? 0) : top),
			0,
		),
		steals: events.filter((e) => e.steal).length,
	};
}
