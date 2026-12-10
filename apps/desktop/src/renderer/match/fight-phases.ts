import type { MatchEvent, Side } from "@rift-legends/contracts";

type Kill = MatchEvent["kills"][number];

/** Second of the game an event starts at. */
export const eventSecond = (e: Pick<MatchEvent, "minute" | "second">) =>
	(e.minute - 1) * 60 + e.second;

/** Second of the game of a kill: a fight's kills carry their own offset. */
export const killSecond = (e: MatchEvent, kill: Kill) =>
	eventSecond(e) + (kill.fightSecond ?? 0);

export type FightPhase = "opening" | "exchange" | "cleanup";

const other = (side: Side): Side => (side === "blue" ? "red" : "blue");

/**
 * The kills of a fight in time order, split into phases (#1272): the opening
 * pick, the exchange (up to the answer to the loser's last kill) and the
 * clean-up (the winner finishing the rest). `sideOf` names a player's side; an unknown killer counts as
 * the winner's. Empty phases are left out.
 */
export function fightPhases(
	event: MatchEvent,
	sideOf: (player: string) => Side | undefined,
): { phase: FightPhase; kills: Kill[] }[] {
	const kills = [...event.kills].sort(
		(a, b) => (a.fightSecond ?? 0) - (b.fightSecond ?? 0),
	);
	const killerSide = ({ killer, victim }: Kill) => {
		const victimSide = sideOf(victim);
		return sideOf(killer) ?? (victimSide ? other(victimSide) : event.side);
	};
	const lastTrade = kills.reduce(
		(last, kill, index) => (killerSide(kill) !== event.side ? index : last),
		-1,
	);
	const split = lastTrade < 0 ? 1 : lastTrade + 2;
	return [
		{ phase: "opening" as const, kills: kills.slice(0, 1) },
		{ phase: "exchange" as const, kills: kills.slice(1, split) },
		{ phase: "cleanup" as const, kills: kills.slice(split) },
	].filter(({ kills }) => kills.length > 0);
}

const TAKEN = new Set<MatchEvent["kind"]>([
	"tower",
	"inhibitor",
	"nexus",
	"grub",
	"dragon",
	"herald",
	"baron",
	"elder",
]);

/**
 * What the winner of a fight took while the losers it killed were still down
 * (#1272), in time order and only up to `now`: the objective after the fight.
 */
export function takenAfter(
	fight: MatchEvent,
	events: readonly MatchEvent[],
	sideOf: (player: string) => Side | undefined,
	now: number,
): MatchEvent[] {
	const start = eventSecond(fight);
	const back = fight.kills
		.filter(({ victim }) => sideOf(victim) !== fight.side)
		.map(({ respawnAt }) => respawnAt ?? 0);
	const until = Math.min(Math.max(0, ...back), now);
	return events
		.filter(
			(e) =>
				e !== fight &&
				e.game === fight.game &&
				e.side === fight.side &&
				TAKEN.has(e.kind) &&
				eventSecond(e) >= start &&
				eventSecond(e) <= until,
		)
		.sort((a, b) => eventSecond(a) - eventSecond(b));
}
